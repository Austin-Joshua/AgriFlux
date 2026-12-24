import { useState, useEffect, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_URL } from '../config';

/**
 * useIoT Hook (Real-Time WebSocket Edition)
 * Provides instant IoT data syncing via Socket.IO with a robust polling fallback.
 */
export const useIoT = () => {
  // UI & Connection State
  const [isLiveMode, setIsLiveMode] = useState(true);
  const [isLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Sensor State
  const [moisture, setMoisture] = useState(45.0);
  const [temperature, setTemperature] = useState(24.5);
  const [humidity, setHumidity] = useState(62.0);
  const [pumpActive, setPumpActive] = useState(false);
  const [lastSync, setLastSync] = useState(new Date());
  const [isStale, setIsStale] = useState(false);
  const [pendingAck, setPendingAck] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);

  // Refs for socket and polling
  const socketRef = useRef<Socket | null>(null);
  const pollingInterval = useRef<NodeJS.Timeout | null>(null);

  /**
   * Simulation Logic (Strictly Development-Only Preview Mode)
   * Never generates random sensor values in production builds.
   */
  useEffect(() => {
    if (isLiveMode || !import.meta.env.DEV) return;

    const interval = setInterval(() => {
      setMoisture((prev) => {
        if (pumpActive) return Math.min(85, prev + 0.4);
        const drift = Math.random() * 0.15 - 0.05;
        return Math.max(20, prev - drift);
      });

      setTemperature((prev) => prev + (Math.random() * 0.1 - 0.05));
      setHumidity((prev) => prev + (Math.random() * 0.2 - 0.1));
      setLastSync(new Date());
      setIsOnline(true);
      setIsStale(false);
    }, 3000);

    return () => clearInterval(interval);
  }, [isLiveMode, pumpActive]);

  /**
   * Socket.IO Integration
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

    // Initialize Socket
    const token = localStorage.getItem('agriflux-token');
    const wsUrl =
      import.meta.env.VITE_WS_URL ||
      (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:5001'
        : 'https://agriflux-backend.onrender.com');

    const socket = io(wsUrl, {
      auth: { token: token || '' },
      reconnectionAttempts: 5,
      timeout: 10000,
    });

    socket.on('connect', () => {
      console.log('📡 [SOCKET] Connected to AgriFlux IoT Gateway');
      setSocketConnected(true);
      setIsOnline(true);
    });

    socket.on('iot-update', (data) => {
      console.log('📡 [SOCKET] Real-time data received');
      setMoisture(data.moisture);
      setTemperature(data.temperature);
      setHumidity(data.humidity);
      setPumpActive(data.pumpStatus);
      setLastSync(new Date(data.timestamp));
      setIsOnline(data.isOnline);
      setIsStale(Boolean(data.isStale));
    });

    socket.on('iot-actuator-ack', (ack) => {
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
    });

    socket.on('iot-control-error', (err) => {
      setPendingAck(false);
      setControlError(err?.message || 'Actuator command rejected by safety interlock.');
    });

    socket.on('disconnect', () => {
      console.warn('📡 [SOCKET] Disconnected');
      setSocketConnected(false);
    });

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [isLiveMode]);

  /**
   * Fallback Polling (Smart Hybrid)
   * If live mode is active AND socket is NOT connected, poll every 5s.
   */
  const fetchLatestData = useCallback(async () => {
    try {
      const token = localStorage.getItem('agriflux-token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const response = await fetch(`${API_URL}/iot-data`, { headers });
      const result = await response.json();
      if (result.success && result.data) {
        const { data } = result;
        setMoisture(data.moisture);
        setTemperature(data.temperature);
        setHumidity(data.humidity);
        setPumpActive(data.pumpStatus);
        setLastSync(new Date(data.timestamp));
        setIsOnline(data.isOnline);
        setIsStale(Boolean(data.isStale));
      }
    } catch {
      setIsOnline(false);
    }
  }, []);

  useEffect(() => {
    if (isLiveMode && !socketConnected) {
      console.info('📡 [FALLBACK] WebSocket inactive, starting 5s polling');
      pollingInterval.current = setInterval(fetchLatestData, 5000);
      fetchLatestData();
    } else {
      if (pollingInterval.current) clearInterval(pollingInterval.current);
    }

    return () => {
      if (pollingInterval.current) clearInterval(pollingInterval.current);
    };
  }, [isLiveMode, socketConnected, fetchLatestData]);

  const togglePump = useCallback(async () => {
    const targetState = !pumpActive;
    setControlError(null);

    if (socketConnected && socketRef.current) {
      // Do NOT optimistically toggle pump state; await hardware ACK or rejection
      setPendingAck(true);
      socketRef.current.emit('iot-control', { pumpStatus: targetState });
      return targetState;
    }

    try {
      const token = localStorage.getItem('agriflux-token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const response = await fetch(`${API_URL}/iot-data/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ pumpStatus: targetState }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const msg = result?.message || 'Pump command rejected by safety interlock.';
        setControlError(msg);
        setPendingAck(false);
        throw new Error(msg);
      }
      setPendingAck(true);
      setLastSync(new Date());
      return targetState;
    } catch (error) {
      setPendingAck(false);
      const msg = error instanceof Error ? error.message : 'Failed to transmit pump command.';
      setControlError(msg);
      throw error;
    }
  }, [pumpActive, socketConnected]);

  const toggleMode = () => setIsLiveMode((prev) => !prev);

  return {
    moisture: Math.round(moisture * 10) / 10,
    temperature: Math.round(temperature * 10) / 10,
    humidity: Math.round(humidity * 10) / 10,
    pumpStatus: pumpActive ? 'ON' : 'OFF',
    pumpActive,
    lastSync,

    isLiveMode,
    isLoading,
    isOnline,
    isStale,
    pendingAck,
    controlError,
    socketConnected,
    isSimulated: !isLiveMode,

    togglePump,
    toggleMode,
  };
};
