import { Buffer } from 'node:buffer';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import process from 'node:process';
import loginHandler from '../api/auth/login.js';
import activationInfoHandler from '../api/auth/activation-info.js';
import activationHandler from '../api/auth/activate.js';

const projectId = process.env.EMULATOR_PROJECT_ID || 'demo-eclochick-security-pwa';
const host = '127.0.0.1';
const databasePort = Number(process.env.EMULATOR_DATABASE_PORT) || 9100;
const authPort = Number(process.env.EMULATOR_AUTH_PORT) || 9199;
const apiPort = Number(process.env.EMULATOR_API_PORT) || 4242;
if (!projectId.startsWith('demo-')) {
  throw new Error('A API local aceita somente projetos Firebase Emulator com prefixo demo-.');
}
const phoneTestOrigin = process.env.EMULATOR_PHONE_ORIGIN;
if (phoneTestOrigin) {
  let url;
  try {
    url = new URL(phoneTestOrigin);
  } catch {
    throw new Error('EMULATOR_PHONE_ORIGIN precisa ser uma origem HTTPS local válida.');
  }

  const octets = url.hostname.split('.').map(Number);
  const privateIpv4 = octets.length === 4
    && octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255)
    && (
      octets[0] === 10
      || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
      || (octets[0] === 192 && octets[1] === 168)
    );
  if (
    url.protocol !== 'https:'
    || url.origin !== phoneTestOrigin
    || !privateIpv4
  ) {
    throw new Error('EMULATOR_PHONE_ORIGIN deve ser HTTPS e usar um IPv4 privado, sem caminho.');
  }
}
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

process.env.FIREBASE_DATABASE_URL = `http://${host}:${databasePort}?ns=${projectId}`;
process.env.FIREBASE_DATABASE_EMULATOR_HOST = `${host}:${databasePort}`;
process.env.FIREBASE_AUTH_EMULATOR_HOST = `${host}:${authPort}`;
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  project_id: projectId,
  private_key_id: 'local-emulator-only',
  private_key: privateKey,
  client_email: `firebase-adminsdk-test@${projectId}.iam.gserviceaccount.com`,
  client_id: '100000000000000000000',
  token_uri: 'https://oauth2.googleapis.com/token',
});
process.env.ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
  'http://localhost:5176',
  'http://127.0.0.1:5176',
  'http://localhost:5178',
  'http://127.0.0.1:5178',
  ...(phoneTestOrigin ? [phoneTestOrigin] : []),
].join(',');
const handlers = new Map([
  ['/api/auth/login', loginHandler],
  ['/api/auth/activation-info', activationInfoHandler],
  ['/api/auth/activate', activationHandler],
]);

function criarResponseAdapter(response) {
  const adapter = {
    setHeader(name, value) {
      response.setHeader(name, value);
    },
    status(code) {
      response.statusCode = code;
      return adapter;
    },
    json(payload) {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(payload));
      return adapter;
    },
    end() {
      response.end();
      return adapter;
    },
  };
  return adapter;
}

const server = createServer((request, response) => {
  const url = new URL(request.url || '/', `http://${host}:${apiPort}`);
  const handler = handlers.get(url.pathname);
  if (!handler) {
    response.writeHead(404).end();
    return;
  }

  const chunks = [];
  let tamanho = 0;
  request.on('data', (chunk) => {
    tamanho += chunk.length;
    if (tamanho > 4096) {
      response.writeHead(413).end();
      request.destroy();
      return;
    }
    chunks.push(chunk);
  });
  request.on('end', async () => {
    if (response.writableEnded) return;
    const req = {
      method: request.method,
      headers: request.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    };
    try {
      await handler(req, criarResponseAdapter(response));
    } catch (error) {
      console.error('Falha no endpoint local do emulador:', error);
      if (!response.writableEnded) response.writeHead(500).end();
    }
  });
});

server.listen(apiPort, host, () => {
  console.log(`API de autenticação local em http://${host}:${apiPort}/api/auth/login`);
  console.log('A API usa somente os emuladores locais de Authentication e Realtime Database.');
});
