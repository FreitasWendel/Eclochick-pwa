import { generateKeyPairSync } from 'node:crypto';
import process from 'node:process';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { provisionActivationCode } from '../api/_lib/activation.js';
import { criarUrlAtivacao } from './_lib/activationUrl.js';
import { writeActivationQr } from './_lib/activationQr.js';

const projectId = 'demo-eclochick-activation';
const hostPort = '127.0.0.1:9200';
const databaseUrl = `http://${hostPort}?ns=${projectId}`;
const [id] = process.argv.slice(2);
const idValido = typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id);
if (!idValido) {
  throw new Error('Uso: npm run emulator:activation:provision -- <ID_DA_CHOCADEIRA>');
}

if (process.env.FIREBASE_DATABASE_EMULATOR_HOST
  && process.env.FIREBASE_DATABASE_EMULATOR_HOST !== hostPort) {
  throw new Error('O provisionador aceita somente o Emulator local em 127.0.0.1:9200.');
}
process.env.FIREBASE_DATABASE_EMULATOR_HOST = hostPort;

function isPrivateIpv4(value) {
  const parts = value.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function validateBaseUrl(value) {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  const privateHttps = url.protocol === 'https:' && isPrivateIpv4(url.hostname);
  if (
    (!loopback && !privateHttps)
    || (url.protocol !== 'http:' && url.protocol !== 'https:')
    || url.pathname !== '/activate'
    || url.search
    || url.hash
  ) {
    throw new Error('EMULATOR_ACTIVATION_BASE_URL deve apontar para /activate em loopback ou HTTPS privado.');
  }
  return url;
}

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const fakeServiceAccount = {
  type: 'service_account',
  project_id: projectId,
  private_key_id: 'activation-emulator-only',
  private_key: privateKey,
  client_email: `firebase-adminsdk-test@${projectId}.iam.gserviceaccount.com`,
  client_id: '100000000000000000000',
  token_uri: 'https://oauth2.googleapis.com/token',
};
const app = initializeApp({
  credential: cert(fakeServiceAccount),
  databaseURL: databaseUrl,
}, `activation-provision-${process.pid}`);

try {
  const database = getDatabase(app);
  const baseUrl = validateBaseUrl(
    process.env.EMULATOR_ACTIVATION_BASE_URL || 'http://127.0.0.1:5178/activate'
  );
  const { token, expiresAt } = await provisionActivationCode(database, { id });
  const activationUrl = criarUrlAtivacao(baseUrl, token);
  const outputPath = writeActivationQr(id, activationUrl);

  console.log(`QR de ativação local gerado para ${id}.`);
  console.log(`Arquivo protegido: ${outputPath}`);
  console.log(`Expira em: ${new Date(expiresAt).toISOString()}`);
  console.log('O token bruto não foi impresso nem persistido fora do QR local.');
} finally {
  await deleteApp(app);
}
