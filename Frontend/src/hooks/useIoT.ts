import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_URL } from '../config';
import { getInMemoryToken, getOptionalAuthHeaders } from '../lib/authToken';
import { getSocketTokenRetryDelayMs } from './socketRetry';
import {
  AckState,
  INITIAL_ACK_STATE,
  onAckTimeout,
  onActuatorAck,
  onCommandSent,
  onTelemetryPumpStatus,
} from './iotAckState';

export interface UseIoTOptions {
  fieldId?: string;
  deviceId?: string;
}

const ACK_TIMEOUT_MS = 15000;

/**
 * useIoT Hook (Scoped Real-Time WebSocket Edition)
 * Subscribes strictly to the selected field/device, sends explicit identifiers on
 * REST and Socket.IO pump commands, marks state UNKNOWN on ACK timeout, only clears
 * UNKNOWN on a matching ACK or telemetry strictly newer than command transmission,
 * and exposes an always-available stopPump() emergency shutoff.
 */
/**
 * Requests a short-lived, socket-only JWT from the same-origin authenticated API.
 * Never persists the token to localStorage/sessionStorage or the REST in-memory slot.
 * Distinguishes auth rejection (401/403 — do not retry) from transient failures (retry with backoff).
 */
async function fetchSocketToken(): Promise<{ token: string | null; stopRetrying: boolean }> {
  try {
    const res = await fetch(`${API_URL}/auth/socket-token`, {
      method: 'POST',
      credentials: 'include',
      headers: getOptionalAuthHeaders(),
    });
    if (res.status === 401 || res.status === 403) {
      return { token: null, stopRetrying: true };
    }
    if (!res.ok) return { token: null, stopRetrying: false };
    const data = await res.json();
    const token = typeof data?.token === 'string' && data.token ? data.token : null;
    return { token, stopRetrying: false };
  } catch {
    return { token: null, stopRetrying: false };
  }
}

export const useIoT = (options: UseIoTOptions = {}) => {
  const { fieldId, deviceId } = options;
  const hasLinkedDevice = Boolean(fieldId && deviceId);

  const [isLiveMode, setIsLiveMode] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [moisture, setMoisture] = useState<number | null>(null);
  const [temperature, setTemperature] = useState<number | null>(null);
  const [humidity, setHumidity] = useState<number | null>(null);
  const [ackState, setAckState] = useState<AckState>(INITIAL_ACK_STATE);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [isStale, setIsStale] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const pollingInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const ackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAckTimer = useCallback(() => {
    if (ackTimeoutRef.current) {
      clearTimeout(ackTimeoutRef.current);
      ackTimeoutRef.current = null;
    }
  }, []);

  const startAckTimer = useCallback(
    (meta: { commandId?: string | null; sentAt?: number; targetPumpStatus?: boolean } = {}) => {
      clearAckTimer();
      setAckState((prev) => onCommandSent(prev, meta));
      ackTimeoutRef.current = setTimeout(() => {
        setAckState((prev) => onAckTimeout(prev));
      }, ACK_TIMEOUT_MS);
    },
    [clearAckTimer]
  );

  useEffect(() => () => clearAckTimer(), [clearAckTimer]);

  // Reset readings whenever the selected field or device changes
  useEffect(() => {
    setMoisture(null);
    setTemperature(null);
    setHumidity(null);
    setAckState(INITIAL_ACK_STATE);
    setLastSync(null);
    setIsOnline(false);
    setIsStale(false);
    setRoomError(null);
    clearAckTimer();
  }, [fieldId, deviceId, clearAckTimer]);

  useEffect(() => {
    if (!isLiveMode) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketConnected(false);
      return;
    }

    let cancelled = false;
    let socket: Socket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    const clearRetryTimer = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const scheduleRetry = () => {
      if (cancelled || retryTimer) return;
      const delay = getSocketTokenRetryDelayMs(retryAttempt);
      retryAttempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!cancelled) void connectWithSocketToken();
      }, delay);
    };

    const wsUrl =
      import.meta.env.VITE_WS_URL ||
      (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:5001'
        : 'https://agriflux-backend.onrender.com');

    const connectWithSocketToken = async () => {
      const { token: initialToken, stopRetrying } = await fetchSocketToken();
      if (cancelled) return;
      if (!initialToken) {
        setSocketConnected(false);
        if (!stopRetrying) scheduleRetry();
        return;
      }

      retryAttempt = 0;
      let usedInitialToken = false;
      socket = io(wsUrl, {
        withCredentials: true,
        auth: (cb) => {
          if (!usedInitialToken) {
            usedInitialToken = true;
            cb({ token: initialToken });
            return;
          }
          void fetchSocketToken().then(({ token: fresh }) => {
            cb(fresh ? { token: fresh } : {});
          });
        },
        reconnectionAttempts: 5,
        timeout: 10000,
      });

      socket.on('connect', () => {
        retryAttempt = 0;
        clearRetryTimer();
        setSocketConnected(true);
        if (fieldId && socket) socket.emit('join-field', fieldId);
      });

      socket.on('room-error', (err) => {
        setRoomError(err?.message || 'Not authorized to subscribe to this field.');
      });

      socket.on('iot-update', (data) => {
        if (fieldId && data.fieldId && data.fieldId !== fieldId) return;
        if (deviceId && data.deviceId && data.deviceId !== deviceId) return;
        if (typeof data.moisture === 'number') setMoisture(data.moisture);
        if (typeof data.temperature === 'number') setTemperature(data.temperature);
        if (typeof data.humidity === 'number') setHumidity(data.humidity);
        if (typeof data.pumpStatus === 'boolean') {
          setAckState((prev) => onTelemetryPumpStatus(prev, data.pumpStatus, data.timestamp));
        }
        setLastSync(data.timestamp ? new Date(data.timestamp) : new Date());
        setIsOnline(Boolean(data.isOnline));
        setIsStale(Boolean(data.isStale));
      });

      socket.on('iot-actuator-ack', (ack) => {
        if (deviceId && ack.deviceId && ack.deviceId !== deviceId) return;
        setAckState((prev) => {
          const next = onActuatorAck(prev, ack);
          if (next !== prev) clearAckTimer();
          return next;
        });
        setLastSync(new Date(ack.acknowledgedAt || Date.now()));
      });

      socket.on('iot-control-accepted', (payload) => {
        const cmdId = payload?.command?.commandId || payload?.commandId || null;
        const issuedAtMs = payload?.command?.issuedAt
          ? Date.parse(payload.command.issuedAt)
          : Date.now();
        startAckTimer({
          commandId: cmdId,
          sentAt: Number.isFinite(issuedAtMs) ? issuedAtMs : Date.now(),
          targetPumpStatus:
            typeof payload?.command?.targetPumpStatus === 'boolean'
              ? payload.command.targetPumpStatus
              : undefined,
        });
      });

      socket.on('iot-control-error', (err) => {
        clearAckTimer();
        setAckState((prev) => ({
          ...prev,
          pendingAck: false,
          pumpStateUnknown: false,
          timedOut: false,
          pendingCommandId: null,
          pendingCommandSentAt: null,
          pendingTargetState: null,
          lateAckNotice: null,
          lateAckNoticeMeta: null,
          controlError: err?.message || 'Actuator command rejected by safety interlock.',
          controlErrorNotice: null,
        }));
      });

      socket.on('disconnect', () => {
        setSocketConnected(false);
      });

      socketRef.current = socket;
    };

    void connectWithSocketToken();

    return () => {
      cancelled = true;
      clearRetryTimer();
      if (socket) {
        socket.disconnect();
      }
      socketRef.current = null;
    };
  }, [isLiveMode, fieldId, deviceId, clearAckTimer, startAckTimer]);

  useEffect(() => {
    if (socketConnected && socketRef.current && fieldId) {
      socketRef.current.emit('join-field', fieldId);
    }
  }, [socketConnected, fieldId]);

  const fetchLatestData = useCallback(async () => {
    if (!fieldId && !deviceId) {
      setIsOnline(false);
      return;
    }
    setIsLoading(true);
    try {
      const token = getInMemoryToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const params = new URLSearchParams();
      if (fieldId) params.set('fieldId', fieldId);
      if (deviceId) params.set('deviceId', deviceId);

      const response = await fetch(`${API_URL}/iot-data?${params.toString()}`, {
        headers,
        credentials: 'include',
      });
      const result = await response.json();
      if (response.ok && result.success && result.data) {
        const { data } = result;
        setMoisture(typeof data.moisture === 'number' ? data.moisture : null);
        setTemperature(typeof data.temperature === 'number' ? data.temperature : null);
        setHumidity(typeof data.humidity === 'number' ? data.humidity : null);
        if (typeof data.pumpStatus === 'boolean') {
          setAckState((prev) => onTelemetryPumpStatus(prev, data.pumpStatus, data.timestamp));
        }
        setLastSync(data.timestamp ? new Date(data.timestamp) : null);
        setIsOnline(Boolean(data.isOnline));
        setIsStale(Boolean(data.isStale));
      } else {
        setIsOnline(false);
        if (response.status === 403) {
          setAckState((prev) => ({
            ...prev,
            controlError: result?.message || 'Access denied for this field or device.',
            controlErrorNotice: null,
          }));
        }
      }
    } catch {
      setIsOnline(false);
    } finally {
      setIsLoading(false);
    }
  }, [fieldId, deviceId]);

  useEffect(() => {
    if (isLiveMode && hasLinkedDevice && !socketConnected) {
      pollingInterval.current = setInterval(fetchLatestData, 5000);
      fetchLatestData();
    } else if (isLiveMode && hasLinkedDevice && socketConnected) {
      fetchLatestData();
      if (pollingInterval.current) clearInterval(pollingInterval.current);
    } else {
      if (pollingInterval.current) clearInterval(pollingInterval.current);
    }

    return () => {
      if (pollingInterval.current) clearInterval(pollingInterval.current);
    };
  }, [isLiveMode, hasLinkedDevice, socketConnected, fetchLatestData]);

  const noDeviceReason = !fieldId
    ? 'Select a field to view telemetry or control its pump.'
    : !deviceId
      ? 'No IoT device is linked to this field. Register a device in My Farms & Devices.'
      : isLiveMode && !isOnline
        ? 'Linked device is offline or has no recent reading.'
        : null;

  const canControl = hasLinkedDevice && !ackState.pendingAck && (!isLiveMode || isOnline);
  const canStopPump = hasLinkedDevice;

  const sendPumpCommand = useCallback(
    async (targetState: boolean) => {
      if (!fieldId || !deviceId) {
        const msg = noDeviceReason || 'Select a field with a linked IoT device first.';
        setAckState((prev) => ({ ...prev, controlError: msg, controlErrorNotice: null }));
        throw new Error(msg);
      }

      const sentAt = Date.now();

      if (socketConnected && socketRef.current) {
        startAckTimer({ sentAt, targetPumpStatus: targetState });
        socketRef.current.emit('iot-control', {
          pumpStatus: targetState,
          fieldId,
          deviceId,
        });
        return targetState;
      }

      try {
        const token = getInMemoryToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const response = await fetch(`${API_URL}/iot-data/control`, {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({ pumpStatus: targetState, fieldId, deviceId }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          const msg = result?.message || 'Pump command rejected by safety interlock.';
          clearAckTimer();
          setAckState((prev) => ({
            ...prev,
            pendingAck: false,
            controlError: msg,
            controlErrorNotice: null,
          }));
          throw new Error(msg);
        }
        const cmdId = result?.command?.commandId || result?.commandId || null;
        startAckTimer({ commandId: cmdId, sentAt, targetPumpStatus: targetState });
        setLastSync(new Date());
        return targetState;
      } catch (error) {
        clearAckTimer();
        const msg = error instanceof Error ? error.message : 'Failed to transmit pump command.';
        setAckState((prev) => ({
          ...prev,
          pendingAck: false,
          controlError: msg,
          controlErrorNotice: null,
        }));
        throw error;
      }
    },
    [socketConnected, fieldId, deviceId, noDeviceReason, clearAckTimer, startAckTimer]
  );

  const togglePump = useCallback(
    () => sendPumpCommand(!ackState.pumpActive),
    [sendPumpCommand, ackState.pumpActive]
  );

  // Emergency shutoff: always sends pumpStatus: false, even when UNKNOWN or offline.
  const stopPump = useCallback(() => sendPumpCommand(false), [sendPumpCommand]);

  const toggleMode = () => setIsLiveMode((prev) => !prev);

  return {
    moisture: moisture === null ? null : Math.round(moisture * 10) / 10,
    temperature: temperature === null ? null : Math.round(temperature * 10) / 10,
    humidity: humidity === null ? null : Math.round(humidity * 10) / 10,
    pumpStatus: ackState.pumpStateUnknown ? 'UNKNOWN' : ackState.pumpActive ? 'ON' : 'OFF',
    pumpActive: ackState.pumpActive,
    pumpStateUnknown: ackState.pumpStateUnknown,
    lateAckNotice: ackState.lateAckNotice,
    lateAckNoticeMeta: ackState.lateAckNoticeMeta,
    controlErrorNotice: ackState.controlErrorNotice,
    lastSync,

    isLiveMode,
    isLoading,
    isOnline,
    isStale,
    pendingAck: ackState.pendingAck,
    controlError: ackState.controlError || roomError,
    socketConnected,
    hasLinkedDevice,
    canControl,
    canStopPump,
    noDeviceReason,
    isSimulated: !isLiveMode,

    togglePump,
    stopPump,
    toggleMode,
    refetch: fetchLatestData,
  };
};
