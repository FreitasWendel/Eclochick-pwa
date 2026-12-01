import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const projectId = 'demo-eclochick-activation';

process.env.VITE_FIREBASE_USE_EMULATOR = 'true';
process.env.VITE_FIREBASE_EMULATOR_PROJECT_ID = projectId;
process.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9200';
process.env.VITE_FIREBASE_DATABASE_EMULATOR_URL = '';
process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9299';
process.env.VITE_AUTH_API_URL = 'http://127.0.0.1:4342/api/auth/login';
process.env.VITE_SIMULATOR_ENABLED = 'false';

const vite = await createViteServer({
  root: projectRoot,
  configFile: path.join(projectRoot, 'vite.config.js'),
  server: {
    host: '127.0.0.1',
    port: 5178,
    strictPort: true,
  },
});

await vite.listen();
vite.printUrls();
process.once('SIGINT', () => void vite.close().finally(() => process.exit(0)));
process.once('SIGTERM', () => void vite.close().finally(() => process.exit(0)));
