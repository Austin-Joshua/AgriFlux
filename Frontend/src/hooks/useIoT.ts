import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_URL } from '../config';

export interface UseIoTOptions {
  fieldId?: string;
  deviceId?: string;
}

const ACK_TIMEOUT_MS = 15000;

/**
 * useIoT Hook (Scoped Real-Time WebSocket Edition)
 * Subscribes strictly to the selected field/device, sends explicit identifiers on
 * REST and Socket.IO pump commands, and times out pending hardware ACKs cleanly.
 */
export const useIoT = (options: UseIoTOptions = {}) => {
  const { fieldId, deviceId } = options;
  const hasLinkedDevice = Boolean(fieldId && deviceId);

  const [isLiveMode, setIsLiveMode] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Sensor State — never initialized with invented readings
  const [moisture, setMoisture] = useState<number | null>(null);
  const [temperature, setTemperature] = useState<number | null>(null);
  const [humidity, setHumidity] = useState<number | null>(null);
  const [pumpActive, setPumpActive] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [pendingAck, setPendingAck] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const pollingInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const ackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAckTimer = useCallback(() => {
    if (ackTimeoutRef.current) {
      clearTimeout(ackTimeoutRef.current);
      ackTimeoutRef.current = null;
    }
  }, []);

  const startAckTimer = useCallback(() => {
    clearAckTimer();
    ackTimeoutRef.current = setTimeout(() => {
      setPendingAck(false);
      setControlError(
        'Timed out waiting for hardware acknowledgement (15s). Pump state was not changed; check device connectivity.'
      );
    }, ACK_TIMEOUT_MS);
  }, [clearAckTimer]);

  useEffect(() => () => clearAckTimer(), [clearAckTimer]);

  // Reset readings whenever the selected field or device changes
  useEffect(() => {
    setMoisture(null);
    setTemperature(null);
    setHumidity(null);
    setPumpActive(false);
    setLastSync(null);
    setIsOnline(false);
    setIsStale(false);
    setRoomError(null);
    setControlError(null);
    setPendingAck(false);
    clearAckTimer();
  }, [fieldId, deviceId, clearAckTimer]);

  /**
   * Socket.IO Integration (scoped to selected field room)
   */
  useEffect(() => {
    if (!isLiveMode) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketConnected(false);
      return;
    }

    const token = localStorage.getItem('agriflux-token');
    if (!token) {
      setSocketConnected(false);
      return;
    }

    const wsUrl =
      import.meta.env.VITE_WS_URL ||
      (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:5001'
        : 'https://agriflux-backend.onrender.com');

    const socket = io(wsUrl, {
      auth: { token },
      reconnectionAttempts: 5,
      timeout: 10000,
    });

    socket.on('connect', () => {
      setSocketConnected(true);
      if (fieldId) {
        socket.emit('join-field', fieldId);
      }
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
      if (typeof data.pumpStatus === 'boolean') setPumpActive(data.pumpStatus);
      setLastSync(data.timestamp ? new Date(data.timestamp) : new Date());
      setIsOnline(Boolean(data.isOnline));
      setIsStale(Boolean(data.isStale));
    });

    socket.on('iot-actuator-ack', (ack) => {
      if (deviceId && ack.deviceId && ack.deviceId !== deviceId) return;
      clearAckTimer();
      setPendingAck(false);
      if (ack.status === 'acknowledged' && typeof ack.pumpStatus === 'boolean') {
        setPumpActive(ack.pumpStatus);
        setControlError(null);
      } else if (ack.status === 'failed') {
        setControlError('Hardware reported actuator failure.');
      }
      setLastSync(new Date(ack.acknowledgedAt || Date.now()));
    });

    socket.on('iot-control-accepted', () => {
      setPendingAck(true);
      setControlError(null);
      startAckTimer();
    });

    socket.on('iot-control-error', (err) => {
      clearAckTimer();
      setPendingAck(false);
      setControlError(err?.message || 'Actuator command rejected by safety interlock.');
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [isLiveMode, fieldId, deviceId, clearAckTimer, startAckTimer]);

  // Re-join room if fieldId changes on an already-connected socket
  useEffect(() => {
    if (socketConnected && socketRef.current && fieldId) {
      socketRef.current.emit('join-field', fieldId);
    }
  }, [socketConnected, fieldId]);

  /**
   * Scoped Fallback Polling (only when fieldId or deviceId is provided)
   */
  const fetchLatestData = useCallback(async () => {
    if (!fieldId && !deviceId) {
      setIsOnline(false);
      return;
    }
    setIsLoading(true);
    try {
      const token = localStorage.getItem('agriflux-token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const params = new URLSearchParams();
      if (fieldId) params.set('fieldId', fieldId);
      if (deviceId) params.set('deviceId', deviceId);

      const response = await fetch(`${API_URL}/iot-data?${params.toString()}`, { headers });
      const result = await response.json();
      if (response.ok && result.success && result.data) {
        const { data } = result;
        setMoisture(typeof data.moisture === 'number' ? data.moisture : null);
        setTemperature(typeof data.temperature === 'number' ? data.temperature : null);
        setHumidity(typeof data.humidity === 'number' ? data.humidity : null);
        setPumpActive(Boolean(data.pumpStatus));
        setLastSync(data.timestamp ? new Date(data.timestamp) : null);
        setIsOnline(Boolean(data.isOnline));
        setIsStale(Boolean(data.isStale));
      } else {
        setIsOnline(false);
        if (response.status === 403) {
          setControlError(result?.message || 'Access denied for this field or device.');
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

  const canControl = hasLinkedDevice && !pendingAck && (!isLiveMode || isOnline);

  const togglePump = useCallback(async () => {
    if (!fieldId || !deviceId) {
      const msg = noDeviceReason || 'Select a field with a linked IoT device first.';
      setControlError(msg);
      throw new Error(msg);
    }

    const targetState = !pumpActive;
    setControlError(null);

    if (socketConnected && socketRef.current) {
      // Do NOT optimistically toggle pump state; await hardware ACK or timeout
      setPendingAck(true);
      startAckTimer();
      socketRef.current.emit('iot-control', {
        pumpStatus: targetState,
        fieldId,
        deviceId,
      });
      return targetState;
    }

    try {
      const token = localStorage.getItem('agriflux-token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const response = await fetch(`${API_URL}/iot-data/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          pumpStatus: targetState,
          fieldId,
          deviceId,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const msg = result?.message || 'Pump command rejected by safety interlock.';
        setControlError(msg);
        clearAckTimer();
        setPendingAck(false);
        throw new Error(msg);
      }
      setPendingAck(true);
      startAckTimer();
      setLastSync(new Date());
      return targetState;
    } catch (error) {
      clearAckTimer();
      setPendingAck(false);
      const msg = error instanceof Error ? error.message : 'Failed to transmit pump command.';
      setControlError(msg);
      throw error;
    }
  }, [pumpActive, socketConnected, fieldId, deviceId, noDeviceReason, clearAckTimer, startAckTimer]);

  const toggleMode = () => setIsLiveMode((prev) => !prev);

  return {
    moisture: moisture === null ? null : Math.round(moisture * 10) / 10,
    temperature: temperature === null ? null : Math.round(temperature * 10) / 10,
    humidity: humidity === null ? null : Math.round(humidity * 10) / 10,
    pumpStatus: pumpActive ? 'ON' : 'OFF',
    pumpActive,
    lastSync,

    isLiveMode,
    isLoading,
    isOnline,
    isStale,
    pendingAck,
    controlError: controlError || roomError,
    socketConnected,
    hasLinkedDevice,
    canControl,
    noDeviceReason,
    isSimulated: !isLiveMode,

    togglePump,
    toggleMode,
    refetch: fetchLatestData,
  };
};
