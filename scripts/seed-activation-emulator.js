import { readFileSync } from 'node:fs';
import process from 'node:process';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, set } from 'firebase/database';

const projectId = 'demo-eclochick-activation';
const emulatorHost = '127.0.0.1';
const emulatorPort = 9200;
const expectedAddress = `${emulatorHost}:${emulatorPort}`;
const configuredAddress = process.env.FIREBASE_DATABASE_EMULATOR_HOST;

if (configuredAddress && configuredAddress !== expectedAddress) {
  throw new Error('O seed de ativação aceita somente o Emulator em 127.0.0.1:9200.');
}

const rules = readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
const fixture = JSON.parse(readFileSync(new URL('../tests/fixtures/chocadeiras.json', import.meta.url), 'utf8'));
const testEnv = await initializeTestEnvironment({
  projectId,
  database: {
    host: emulatorHost,
    port: emulatorPort,
    rules,
  },
});

try {
  await testEnv.clearDatabase();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), 'CHOCADEIRAS'), fixture.CHOCADEIRAS);
  });
  console.log('Três chocadeiras de teste importadas no Emulator de ativação local.');
  console.log('Nenhuma credencial foi criada; gere um QR individual pelo provisionador local.');
} finally {
  await testEnv.cleanup();
}
