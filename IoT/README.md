# AgriFlux IoT node (ESP32)

One ESP32 reads soil moisture and air temperature/humidity, and switches a water pump relay.

## Hardware
ESP32, capacitive soil moisture sensor (GPIO 34), DHT22 (GPIO 4), relay module (GPIO 26).

## Setup
1. **Register the device** (once) with a farmer login token:
   ```
   curl -X POST https://agriflux-backend.onrender.com/api/farms/FARM_ID/devices \
     -H "Authorization: Bearer LOGIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"deviceId":"esp32-plot-1","fieldId":"FIELD_ID"}'
   ```
   Copy `deviceToken` from the reply. It is shown only once.
2. In the sketch set Wi-Fi, `DEVICE_ID`, `DEVICE_TOKEN` and `ROOT_CA`.
   To get the certificate, open the backend URL in a browser, view the certificate chain,
   export the top (root) certificate as PEM and paste it between the `CERT` markers.
3. Install the `ArduinoJson` and `DHT sensor library` libraries, then upload.
4. Calibrate: note the raw soil value in dry air and in water; set `SOIL_RAW_DRY` / `SOIL_RAW_WET`.
5. If the relay is ON when it should be OFF, set `RELAY_ACTIVE_HIGH = false`.

## Protocol
Every request carries `x-device-id` and `x-iot-api-key`.

| Call | Purpose |
|---|---|
| `POST /api/iot-data` | `{moisture, temperature, humidity, pumpStatus}` |
| `GET /api/iot-data/pending-command` | newest unexpired pump command, or `null` |
| `POST /api/iot-data/actuator-ack` | `{commandId, status}` after switching the relay |

## Safety behaviour
- Pump is OFF at boot.
- Pump turns OFF after 15 minutes, or after 30 seconds without the server.
- Invalid sensor readings are not sent, so the server will not start the pump.

## Test before connecting a pump
Use an LED or an unloaded relay first: ON, STOP, unplug Wi-Fi while ON, unplug the soil sensor.
An acknowledgement confirms the relay pin switched. It does not measure water flow.
