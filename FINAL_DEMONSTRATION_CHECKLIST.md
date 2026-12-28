# AgriFlux — Physical IoT Final Demonstration Checklist (`FINAL_DEMONSTRATION_CHECKLIST.md`)

**Status:** **NOT YET PHYSICALLY VALIDATED** — Reserved for final human hardware demonstration.  
*Simulated device messages must never be presented as physical IoT evidence.*

## Safety Pre-Checks (Required Before Power-On)
- [ ] Verify relay board logic polarity (`RELAY_ACTIVE_HIGH` in `IoT/esp32_soil_sensor.ino`).
- [ ] Isolate mains AC pump power with an appropriate fuse/SSR/contactor or bench-test first with a low-voltage LED/indicator load.
- [ ] Confirm `MAX_PUMP_RUN_MS` (`15 min`) and `SERVER_LOST_OFF_MS` (`30 s`) remain enabled.
- [ ] Confirm `ROOT_CA` PEM matches the deployed backend TLS certificate chain (firmware refuses to connect when empty — no `setInsecure()`).

## Step-by-Step Reproducible Demonstration Procedure

| Step | Action | Expected Result / Log | PASS / FAIL |
|---:|---|---|---|
| 1 | **Register Device** in AgriFlux `/irrigation` → `Add Sensor / Pump Device` | Unique `afdev_...` token displayed **once**; MongoDB `devices` stores SHA-256 `credentialHash` only | ☐ |
| 2 | **Flash ESP32** (`IoT/esp32_soil_sensor.ino` v2.0.0) with Wi-Fi, `DEVICE_ID`, `DEVICE_TOKEN`, `ROOT_CA`, calibrated `SOIL_RAW_DRY` / `SOIL_RAW_WET` | Serial log connects via TLS without `[SETUP] ROOT_CA is empty` | ☐ |
| 3 | **Verify Device Auth Rejection** (wrong token via `curl` — wiring-independent check) | `POST /api/iot-data` returns `401` | ☐ |
| 4 | **Stream Real Sensor Readings** (DHT22 + capacitive moisture probe in dry air & damp soil) | `POST /api/iot-data` returns `201`; unplugging sensor stops transmission (`[SENSOR] invalid reading`) | ☐ |
| 5 | **Verify Database Persistence** | New rows appear in Atlas `iotreadings` with `isSimulated: false`, matching `deviceId` & `fieldId` | ☐ |
| 6 | **Verify Dashboard Live Updates** (open `/irrigation` & refresh browser) | `Live Connected` badge stays green after `page.reload()` via `/api/auth/socket-token`; real moisture/temp/humidity update live | ☐ |
| 7 | **Initiate Pump ON Command** (with fresh `<15m` telemetry) | REST/WS returns `202 pending_acknowledgement` — UI does **NOT** claim pump active before ACK | ☐ |
| 8 | **Verify Relay Switching & ACK** | ESP32 polls `GET /pending-command`, switches GPIO 26 relay ON, sends `POST /actuator-ack`; UI transitions to `Pump Active / ON` | ☐ |
| 9 | **Initiate Emergency `STOP PUMP`** | ESP32 receives `targetPumpStatus: false`, switches relay OFF, sends ACK; UI confirms `OFF` | ☐ |
| 10 | **Failure & Reconnection Test** (disconnect Wi-Fi while pump ON) | Within `30 s`, ESP32 logs `[SAFETY] server unreachable, pump OFF` and opens relay; after reconnect, telemetry resumes | ☐ |
