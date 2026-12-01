import process from 'node:process';

process.env.EMULATOR_PROJECT_ID = 'demo-eclochick-activation';
process.env.EMULATOR_DATABASE_PORT = '9200';
process.env.EMULATOR_AUTH_PORT = '9299';
process.env.EMULATOR_API_PORT = '4342';

await import('./emulator-auth-server.js');
