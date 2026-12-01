import { readFileSync } from 'node:fs';
import process from 'node:process';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { ref, set, update } from 'firebase/database';

const [emulatorHost, emulatorPort] = (
  process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'
).split(':');
const rules = readFileSync(
  new URL('../database.rules.emulator.json', import.meta.url),
  'utf8'
);
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/chocadeiras.json', import.meta.url), 'utf8')
);

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-eclochick-simulator-rules',
    database: {
      host: emulatorHost,
      port: Number(emulatorPort) || 9000,
      rules,
    },
  });
}, 30000);

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearDatabase();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), 'CHOCADEIRAS'), fixture.CHOCADEIRAS);
    await set(ref(context.database(), 'ACCESS_CREDENTIALS/CHOC-001'), { active: true });
  });
});

function bancoAutenticado() {
  return testEnv.authenticatedContext('CHOC-001', {
    chocadeiraId: 'CHOC-001',
  }).database();
}

describe('Emulator sensor write validation', () => {
  it('allows valid numeric readings for the authenticated equipment', async () => {
    await assertSucceeds(
      update(ref(bancoAutenticado(), 'CHOCADEIRAS/CHOC-001/sensores'), {
        temperatura: 37.5,
        umidade: 60,
      })
    );
  });

  it.each([
    { temperatura: 37.4, umidade: 60 },
    { temperatura: 37.9, umidade: 60 },
    { temperatura: 1_000_000, umidade: 60 },
    { temperatura: 10_000_000, umidade: 60 },
    { temperatura: '37.5', umidade: 60 },
    { temperatura: null, umidade: 60 },
    { temperatura: true, umidade: 60 },
    { temperatura: 37.5, umidade: -1 },
    { temperatura: 37.5, umidade: 101 },
  ])('denies direct database writes with invalid sensor values (%o)', async (leitura) => {
    await assertFails(
      update(ref(bancoAutenticado(), 'CHOCADEIRAS/CHOC-001/sensores'), leitura)
    );
  });
});
