import { createServer as createHttpsServer } from 'node:https';
import { request as httpRequest } from 'node:http';
import { readFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const projectId = 'demo-eclochick-security-pwa';
const host = process.env.PHONE_TEST_HOST || '';
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const pfxPath = process.env.PHONE_TEST_PFX_PATH
  || path.join(projectRoot, '.local', 'phone-test', 'phone-test-server.pfx');
const passwordPath = path.join(path.dirname(pfxPath), 'phone-test-server-password.txt');

function isPrivateIpv4(address) {
  if (!isIPv4(address)) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

if (!isPrivateIpv4(host)) {
  throw new Error('PHONE_TEST_HOST deve ser o IPv4 privado desta máquina na rede local.');
}

const tlsOptions = {
  pfx: readFileSync(pfxPath),
  passphrase: readFileSync(passwordPath, 'utf8').trim(),
};

function createTlsProxy(port, targetPort) {
  const server = createHttpsServer(tlsOptions, (request, response) => {
    const upstream = httpRequest({
      hostname: '127.0.0.1',
      port: targetPort,
      method: request.method,
      path: request.url,
      headers: {
        ...request.headers,
        host: `127.0.0.1:${targetPort}`,
      },
    }, (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    });

    upstream.on('error', (error) => {
      console.error(`Proxy HTTPS ${port} -> loopback ${targetPort}:`, error.message);
      if (!response.headersSent) response.writeHead(502);
      response.end('Emulador local indisponível.');
    });

    request.pipe(upstream);
  });

  server.on('upgrade', (request, socket, head) => {
    const upstream = httpRequest({
      hostname: '127.0.0.1',
      port: targetPort,
      method: request.method,
      path: request.url,
      headers: {
        ...request.headers,
        host: `127.0.0.1:${targetPort}`,
      },
    });

    upstream.on('upgrade', (upstreamResponse, upstreamSocket, upstreamHead) => {
      const status = `HTTP/${upstreamResponse.httpVersion} ${upstreamResponse.statusCode} ${upstreamResponse.statusMessage}\r\n`;
      socket.write(status);
      for (const [name, value] of Object.entries(upstreamResponse.headers)) {
        if (Array.isArray(value)) {
          for (const item of value) socket.write(`${name}: ${item}\r\n`);
        } else if (value !== undefined) {
          socket.write(`${name}: ${value}\r\n`);
        }
      }
      socket.write('\r\n');
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) upstreamSocket.write(head);
      upstreamSocket.pipe(socket);
      socket.pipe(upstreamSocket);
    });

    upstream.on('response', (response) => {
      socket.end(`HTTP/1.1 ${response.statusCode || 502} ${response.statusMessage || 'Bad Gateway'}\r\n\r\n`);
    });
    upstream.on('error', (error) => {
      console.error(`WebSocket proxy HTTPS ${port} -> loopback ${targetPort}:`, error.message);
      socket.destroy();
    });
    upstream.end();
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}

process.env.VITE_FIREBASE_USE_EMULATOR = 'true';
process.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST = '';
process.env.VITE_FIREBASE_DATABASE_EMULATOR_URL = `https://${host}:9101?ns=${projectId}`;
process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST = `https://${host}:9198`;
process.env.VITE_AUTH_API_URL = '/api/auth/login';
process.env.VITE_SIMULATOR_ENABLED = 'false';

const proxyServers = [];
let vite;

async function stop() {
  await Promise.all(proxyServers.map((server) => new Promise((resolve) => server.close(resolve))));
  if (vite) await vite.close();
}

try {
  proxyServers.push(await createTlsProxy(9198, 9199));
  proxyServers.push(await createTlsProxy(9101, 9100));

  vite = await createViteServer({
    root: projectRoot,
    configFile: path.join(projectRoot, 'vite.config.js'),
    server: {
      host,
      port: 5177,
      strictPort: true,
      https: tlsOptions,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:4242',
          changeOrigin: true,
        },
      },
    },
  });
  await vite.listen();

  console.log(`PWA HTTPS local: https://${host}:5177`);
  console.log(`Auth Emulator via HTTPS proxy: https://${host}:9198`);
  console.log(`RTDB Emulator via HTTPS proxy: https://${host}:9101`);
  console.log('Os emuladores originais e a API permanecem vinculados somente a loopback.');

  process.once('SIGINT', () => void stop().finally(() => process.exit(0)));
  process.once('SIGTERM', () => void stop().finally(() => process.exit(0)));
} catch (error) {
  await stop();
  throw error;
}
