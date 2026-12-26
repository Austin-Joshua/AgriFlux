export interface AckState {
  pumpActive: boolean;
  pendingAck: boolean;
  pumpStateUnknown: boolean;
  timedOut: boolean;
  controlError: string | null;
  lateAckNotice: string | null;
}

export const INITIAL_ACK_STATE: AckState = {
  pumpActive: false,
  pendingAck: false,
  pumpStateUnknown: false,
  timedOut: false,
  controlError: null,
  lateAckNotice: null,
};

export const ACK_TIMEOUT_MESSAGE =
  'Pump state is UNKNOWN — timed out waiting for hardware acknowledgement (15s). Please check the pump physically before sending another command.';

export function onCommandSent(state: AckState): AckState {
  return {
    ...state,
    pendingAck: true,
    pumpStateUnknown: false,
    timedOut: false,
    controlError: null,
    lateAckNotice: null,
  };
}

export function onAckTimeout(state: AckState): AckState {
  return {
    ...state,
    pendingAck: false,
    pumpStateUnknown: true,
    timedOut: true,
    controlError: ACK_TIMEOUT_MESSAGE,
    lateAckNotice: null,
  };
}

export function onActuatorAck(
  state: AckState,
  ack: { status?: string; pumpStatus?: boolean }
): AckState {
  const wasLate = state.timedOut;
  if (ack.status === 'acknowledged' && typeof ack.pumpStatus === 'boolean') {
    return {
      pumpActive: ack.pumpStatus,
      pendingAck: false,
      pumpStateUnknown: false,
      timedOut: false,
      controlError: null,
      lateAckNotice: wasLate
        ? `Late hardware acknowledgement received: pump is confirmed ${ack.pumpStatus ? 'ON' : 'OFF'}.`
        : null,
    };
  }
  if (ack.status === 'failed') {
    return {
      ...state,
      pendingAck: false,
      pumpStateUnknown: false,
      timedOut: false,
      lateAckNotice: null,
      controlError: wasLate
        ? 'Late hardware acknowledgement reported actuator failure. Please check the pump physically.'
        : 'Hardware reported actuator failure.',
    };
  }
  return state;
}

export function onTelemetryPumpStatus(state: AckState, pumpStatus: boolean): AckState {
  if (!state.timedOut) {
    return { ...state, pumpActive: pumpStatus };
  }
  return {
    pumpActive: pumpStatus,
    pendingAck: false,
    pumpStateUnknown: false,
    timedOut: false,
    controlError: null,
    lateAckNotice: `Late telemetry update received: pump is now reported ${pumpStatus ? 'ON' : 'OFF'}.`,
  };
}
