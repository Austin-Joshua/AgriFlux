/**
 * AgriFlux - ESP32 Soil Sensor + Pump Node (v2.0.0)
 * -------------------------------------------------
 * - Sends real soil moisture, air temperature and humidity (never made-up values)
 * - Polls for pump commands, switches the relay, then acknowledges
 * - Turns the pump OFF by itself if the server is lost or it has run too long
 *
 * Libraries (Arduino Library Manager): "ArduinoJson" and "DHT sensor library" (Adafruit)
 * Setup and calibration: see IoT/README.md
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>

// ---- Fill these in --------------------------------------------------------
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* API_BASE      = "https://agriflux-backend.onrender.com/api/iot-data";
const char* DEVICE_ID     = "YOUR_DEVICE_ID";     // as registered in AgriFlux
const char* DEVICE_TOKEN  = "YOUR_DEVICE_TOKEN";  // shown once at registration
// Root certificate (PEM) of the server. Required: without it the node will not connect.
const char* ROOT_CA = R"CERT(
)CERT";

// ---- Wiring ---------------------------------------------------------------
const int SOIL_PIN = 34;            // capacitive moisture sensor (analog)
const int DHT_PIN = 4;              // DHT22 data pin
const int RELAY_PIN = 26;           // pump relay
const bool RELAY_ACTIVE_HIGH = true; // many relay boards need false

// ---- Calibration (measure on your own sensor) -----------------------------
const int SOIL_RAW_DRY = 3000;      // reading in dry air
const int SOIL_RAW_WET = 1300;      // reading in water

// ---- Timing and safety ----------------------------------------------------
const unsigned long COMMAND_POLL_MS    = 3000;
const unsigned long TELEMETRY_MS       = 10000;
const unsigned long MAX_PUMP_RUN_MS    = 15UL * 60UL * 1000UL;
const unsigned long SERVER_LOST_OFF_MS = 30000;

DHT dht(DHT_PIN, DHT22);
WiFiClientSecure tls;

bool pumpOn = false;
unsigned long pumpStartedAt = 0;
unsigned long lastServerContactAt = 0;
unsigned long lastPollAt = 0;
unsigned long lastTelemetryAt = 0;
unsigned long lastWifiRetryAt = 0;
String lastCommandId = "";
String unsentAckId = "";

void setPump(bool on) {
  digitalWrite(RELAY_PIN, (on == RELAY_ACTIVE_HIGH) ? HIGH : LOW);
  if (on && !pumpOn) pumpStartedAt = millis();
  pumpOn = on;
}

// Returns the HTTP status (negative on network failure).
int request(const char* method, const String& path, const String& body, String* response) {
  if (WiFi.status() != WL_CONNECTED || strlen(ROOT_CA) < 100) return -1;

  HTTPClient http;
  http.setConnectTimeout(5000);
  http.setTimeout(5000);
  if (!http.begin(tls, String(API_BASE) + path)) return -1;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-id", DEVICE_ID);
  http.addHeader("x-iot-api-key", DEVICE_TOKEN);

  int code = (strcmp(method, "GET") == 0) ? http.GET() : http.POST(body);
  if (code >= 200 && code < 300) {
    lastServerContactAt = millis();
    if (response) *response = http.getString();
  } else {
    Serial.printf("[HTTP] %s %s -> %d\n", method, path.c_str(), code);
  }
  http.end();
  return code;
}

void sendAck() {
  if (unsentAckId.length() == 0) return;
  String body = "{\"commandId\":\"" + unsentAckId + "\",\"status\":\"acknowledged\"}";
  int code = request("POST", "/actuator-ack", body, nullptr);

  // 410: the server gave up on this command, so do not leave the pump running for it.
  if (code == 410) setPump(false);
  if ((code >= 200 && code < 300) || code == 404 || code == 409 || code == 410) {
    unsentAckId = "";
    lastTelemetryAt = 0; // report the new pump state straight away
  }
}

void pollCommand() {
  String response;
  if (request("GET", "/pending-command", "", &response) != 200) return;

  JsonDocument doc;
  if (deserializeJson(doc, response) || doc["command"].isNull()) return;

  String id = doc["command"]["commandId"].as<String>();
  if (!doc["command"]["targetPumpStatus"].is<bool>() || id.length() == 0) return;

  // The server repeats a command until it is acknowledged; execute it only once.
  if (id != lastCommandId) {
    lastCommandId = id;
    setPump(doc["command"]["targetPumpStatus"].as<bool>());
  }
  unsentAckId = id;
  sendAck();
}

void sendTelemetry() {
  int raw = analogRead(SOIL_PIN);
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  // A broken or unplugged sensor sends nothing, so the server refuses to start the pump.
  if (raw < 200 || raw > 3900 || isnan(temperature) || isnan(humidity)) {
    Serial.printf("[SENSOR] invalid reading (soil raw %d), not sent\n", raw);
    return;
  }

  long moisture = constrain(map(raw, SOIL_RAW_DRY, SOIL_RAW_WET, 0, 100), 0, 100);

  String body = "{\"moisture\":" + String(moisture) +
                ",\"temperature\":" + String(temperature, 1) +
                ",\"humidity\":" + String(humidity, 1) +
                ",\"pumpStatus\":" + (pumpOn ? "true" : "false") + "}";
  request("POST", "", body, nullptr);
}

void enforceSafety() {
  if (!pumpOn) return;
  unsigned long now = millis();
  if (now - pumpStartedAt >= MAX_PUMP_RUN_MS) {
    Serial.println("[SAFETY] maximum run time reached, pump OFF");
    setPump(false);
  } else if (now - lastServerContactAt >= SERVER_LOST_OFF_MS) {
    Serial.println("[SAFETY] server unreachable, pump OFF");
    setPump(false);
  }
}

void setup() {
  // Drive the relay to OFF before anything else.
  digitalWrite(RELAY_PIN, RELAY_ACTIVE_HIGH ? LOW : HIGH);
  pinMode(RELAY_PIN, OUTPUT);
  setPump(false);

  Serial.begin(115200);
  dht.begin();
  if (strlen(ROOT_CA) < 100) Serial.println("[SETUP] ROOT_CA is empty; see IoT/README.md");
  tls.setCACert(ROOT_CA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void loop() {
  enforceSafety();

  unsigned long now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (now - lastWifiRetryAt >= 10000) {
      lastWifiRetryAt = now;
      WiFi.reconnect();
    }
    delay(100);
    return;
  }

  if (now - lastPollAt >= COMMAND_POLL_MS) {
    lastPollAt = now;
    if (unsentAckId.length() > 0) sendAck();
    pollCommand();
    enforceSafety();
  }
  if (lastTelemetryAt == 0 || now - lastTelemetryAt >= TELEMETRY_MS) {
    lastTelemetryAt = now;
    sendTelemetry();
  }
  delay(100);
}
