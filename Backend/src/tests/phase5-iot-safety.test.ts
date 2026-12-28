import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { controlPump, getPendingCommand } from '../controllers/iot.controller';

function makeRes() {
  const out: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res: any = {
    status(c: number) {
      out.statusCode = c;
      return res;
    },
    json(b: any) {
      out.body = b;
      return res;
    },
  };
  return { res, out };
}

export async function runPhase5IoTSafetyTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const run = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      results.push({ name, passed: true });
    } catch (err: any) {
      results.push({ name, passed: false, error: err?.message || String(err) });
    }
  };

  await run(
    'Phase5 IoT 1: controlPump rejects non-boolean pumpStatus ("false" must NEVER coerce to pump ON)',
    async () => {
      for (const badVal of ['false', 'true', 1, 0, {}, [], null, undefined]) {
        const { res, out } = makeRes();
        await controlPump(
          { user: { id: 'u1', role: 'farmer' }, body: { pumpStatus: badVal } } as any,
          res
        );
        assert.strictEqual(
          out.statusCode,
          400,
          `Expected 400 for pumpStatus=${JSON.stringify(badVal)}, got ${out.statusCode}`
        );
      }
    }
  );

  await run('Phase5 IoT 2: getPendingCommand requires device credentials (401)', async () => {
    const { res, out } = makeRes();
    await getPendingCommand({} as any, res);
    assert.strictEqual(out.statusCode, 401);
    const ctrlSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/iot.controller.ts'),
      'utf8'
    );
    assert.ok(ctrlSrc.includes('expiresAt: newest.expiresAt'));
  });

  await run(
    'Phase5 IoT 3: ESP32 firmware enforces TLS CA, watchdog, relay-OFF boot, DHT bounds, JsonDocument ACK & safety ACK drop',
    () => {
      const ino = fs.readFileSync(
        path.resolve(__dirname, '../../../IoT/esp32_soil_sensor.ino'),
        'utf8'
      );
      assert.strictEqual(
        ino.includes('setInsecure'),
        false,
        'Firmware must never call setInsecure'
      );
      assert.ok(ino.includes('tls.setCACert(ROOT_CA)'));
      assert.ok(ino.includes('strlen(ROOT_CA) < 100'));
      assert.ok(ino.includes('esp_task_wdt.h'));
      assert.ok(ino.includes('esp_task_wdt_reset()'));
      assert.ok(ino.includes('MAX_PUMP_RUN_MS    = 15UL * 60UL * 1000UL'));
      assert.ok(ino.includes('SERVER_LOST_OFF_MS = 30000'));
      assert.ok(ino.includes('temperature < -20.0f || temperature > 70.0f'));
      assert.ok(ino.includes('humidity < 0.0f || humidity > 100.0f'));
      assert.ok(ino.includes('serializeJson(ackDoc, body)'));
      assert.ok(
        ino.includes('if (unsentAckTargetOn) { unsentAckId = ""; unsentAckTargetOn = false; }')
      );
      assert.ok(ino.includes('tls.stop()'));
    }
  );

  await run(
    'Phase5 IoT 4: IrrigationIntelligence warns that STOP is not confirmed until hardware ACKs',
    () => {
      const ui = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/pages/IrrigationIntelligence.tsx'),
        'utf8'
      );
      assert.ok(
        ui.includes(
          'STOP command sent. The pump is NOT confirmed stopped until hardware acknowledges'
        )
      );
    }
  );

  return results;
}
