import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, set } from 'firebase/database';
import { criarHashPin } from '../api/_lib/pin.js';

const projectId = 'demo-eclochick-security-pwa';
const [emulatorHost, emulatorPort] = (
  process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9100'
).split(':');
const loopbackHosts = new Set(['127.0.0.1', 'localhost', '::1']);

if (!loopbackHosts.has(emulatorHost)) {
  throw new Error('O seed exige um host loopback do Firebase Database Emulator.');
}

const rules = readFileSync(new URL('../database.rules.emulator.json', import.meta.url), 'utf8');
const fixture = JSON.parse(readFileSync(new URL('../tests/fixtures/chocadeiras.json', import.meta.url), 'utf8'));
const ids = Object.keys(fixture.CHOCADEIRAS);
const testEnv = await initializeTestEnvironment({
  projectId,
  database: {
    host: emulatorHost,
    port: Number(emulatorPort) || 9000,
    rules,
  },
});

try {
  await testEnv.clearDatabase();
  const pinsUsados = new Set();
  const pinsPorId = new Map();

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.database();
    await assertSucceeds(set(ref(database, 'CHOCADEIRAS'), fixture.CHOCADEIRAS));

    for (const id of ids) {
      let pin;
      do {
        pin = String(randomInt(10000000, 100000000));
      } while (pinsUsados.has(pin));
      pinsUsados.add(pin);
      pinsPorId.set(id, pin);

      const credencial = await criarHashPin(pin);
      await assertSucceeds(set(ref(database, `ACCESS_CREDENTIALS/${id}`), {
        ...credencial,
        active: true,
        updatedAt: new Date().toISOString(),
      }));
    }
  });

  console.log('Dados dos três equipamentos importados no Firebase Emulator local.');
  console.log('PINs temporários individuais (não foram gravados em texto puro):');
  for (const [id, pin] of pinsPorId) console.log(`${id}: ${pin}`);
} finally {
  await testEnv.cleanup();
}
