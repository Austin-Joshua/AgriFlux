export interface AckNotice {
  key: string;
  fallback: string;
  params?: Record<string, string>;
}

export interface AckState {
  pumpActive: boolean;
  pendingAck: boolean;
  pumpStateUnknown: boolean;
  timedOut: boolean;
  pendingCommandId: string | null;
  pendingCommandSentAt: number | null;
  pendingTargetState: boolean | null;
  controlError: string | null;
  controlErrorNotice: AckNotice | null;
  lateAckNotice: string | null;
  lateAckNoticeMeta: AckNotice | null;
}

export const INITIAL_ACK_STATE: AckState = {
  pumpActive: false,
  pendingAck: false,
  pumpStateUnknown: false,
  timedOut: false,
  pendingCommandId: null,
  pendingCommandSentAt: null,
  pendingTargetState: null,
  controlError: null,
  controlErrorNotice: null,
  lateAckNotice: null,
  lateAckNoticeMeta: null,
};

export const ACK_TIMEOUT_MESSAGE =
  'Pump state is UNKNOWN — timed out waiting for hardware acknowledgement (15s). Please check the pump physically before sending another command.';

export function onCommandSent(
  state: AckState,
  meta: { commandId?: string | null; sentAt?: number; targetPumpStatus?: boolean } = {}
): AckState {
  const sentAt = typeof meta.sentAt === 'number' ? meta.sentAt : Date.now();
  return {
    ...state,
    pendingAck: true,
    pumpStateUnknown: false,
    timedOut: false,
    pendingCommandId: meta.commandId ?? null,
    pendingCommandSentAt: sentAt,
    pendingTargetState:
      typeof meta.targetPumpStatus === 'boolean' ? meta.targetPumpStatus : null,
    controlError: null,
    controlErrorNotice: null,
    lateAckNotice: null,
    lateAckNoticeMeta: null,
  };
}

export function onAckTimeout(state: AckState): AckState {
  return {
    ...state,
    pendingAck: false,
    pumpStateUnknown: true,
    timedOut: true,
    controlError: ACK_TIMEOUT_MESSAGE,
    controlErrorNotice: {
      key: 'irrigation.ackTimeout',
      fallback: ACK_TIMEOUT_MESSAGE,
    },
    lateAckNotice: null,
    lateAckNoticeMeta: null,
  };
}

export function onActuatorAck(
  state: AckState,
  ack: { status?: string; pumpStatus?: boolean; commandId?: string; acknowledgedAt?: string | number }
): AckState {
  // While awaiting or UNKNOWN, only accept an ACK matching the tracked commandId.
  if ((state.pumpStateUnknown || state.pendingAck) && state.pendingCommandId) {
    if (!ack.commandId || ack.commandId !== state.pendingCommandId) {
      return state;
    }
  }

  const wasLate = state.timedOut || state.pumpStateUnknown;
  if (ack.status === 'acknowledged' && typeof ack.pumpStatus === 'boolean') {
    const label = ack.pumpStatus ? 'ON' : 'OFF';
    const lateFallback = `Late hardware acknowledgement received: pump is confirmed ${label}.`;
    return {
      pumpActive: ack.pumpStatus,
      pendingAck: false,
      pumpStateUnknown: false,
      timedOut: false,
      pendingCommandId: null,
      pendingCommandSentAt: null,
      pendingTargetState: null,
      controlError: null,
      controlErrorNotice: null,
      lateAckNotice: wasLate ? lateFallback : null,
      lateAckNoticeMeta: wasLate
        ? {
            key: 'irrigation.ackLateConfirmed',
            fallback: lateFallback,
            params: { state: label },
          }
        : null,
    };
  }
  if (ack.status === 'failed') {
    const fallback = wasLate
      ? 'Late hardware acknowledgement reported actuator failure. Please check the pump physically.'
      : 'Hardware reported actuator failure. Please check the pump physically.';
    return {
      ...state,
      pendingAck: false,
      pumpStateUnknown: false,
      timedOut: false,
      pendingCommandId: null,
      pendingCommandSentAt: null,
      pendingTargetState: null,
      lateAckNotice: null,
      lateAckNoticeMeta: null,
      controlError: fallback,
      controlErrorNotice: {
        key: wasLate ? 'irrigation.ackLateFailed' : 'irrigation.ackFailed',
        fallback,
      },
    };
  }
  return state;
}

export function onTelemetryPumpStatus(
  state: AckState,
  pumpStatus: boolean,
  telemetryTimestamp?: string | number | Date | null
): AckState {
  if (!state.timedOut && !state.pumpStateUnknown) {
    return { ...state, pumpActive: pumpStatus };
  }

  // Only clear UNKNOWN if telemetry is strictly newer than when the command was sent.
  const sentAt = state.pendingCommandSentAt;
  const tsMs =
    telemetryTimestamp instanceof Date
      ? telemetryTimestamp.getTime()
      : typeof telemetryTimestamp === 'number'
        ? telemetryTimestamp
        : typeof telemetryTimestamp === 'string'
          ? Date.parse(telemetryTimestamp)
          : NaN;

  if (sentAt === null || !Number.isFinite(tsMs) || tsMs <= sentAt) {
    return state;
  }

  const label = pumpStatus ? 'ON' : 'OFF';
  const fallback = `Late telemetry update received: pump is now reported ${label}.`;
  return {
    pumpActive: pumpStatus,
    pendingAck: false,
    pumpStateUnknown: false,
    timedOut: false,
    pendingCommandId: null,
    pendingCommandSentAt: null,
    pendingTargetState: null,
    controlError: null,
    controlErrorNotice: null,
    lateAckNotice: fallback,
    lateAckNoticeMeta: {
      key: 'irrigation.ackLateTelemetry',
      fallback,
      params: { state: label },
    },
  };
}
