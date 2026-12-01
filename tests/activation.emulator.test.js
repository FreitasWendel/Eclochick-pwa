import { createHash, randomBytes, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from '@firebase/app';
import {
  connectAuthEmulator,
  inMemoryPersistence,
  initializeAuth,
  signInWithCustomToken,
  signOut,
} from '@firebase/auth';
import { connectDatabaseEmulator, get, getDatabase as getClientDatabase, ref } from 'firebase/database';
import { getAdminDatabase } from '../api/_lib/firebaseAdmin.js';
import {
  ativarPorToken,
  criarLimitadorAtivacao,
  hashActivationToken,
  limparLimitesExpirados,
  provisionActivationCode,
} from '../api/_lib/activation.js';
import { verificarHashPin } from '../api/_lib/pin.js';
import loginHandler from '../api/auth/login.js';
import activationInfoHandler from '../api/auth/activation-info.js';
import activationHandler from '../api/auth/activate.js';

const projectId = 'demo-eclochick-activation';
const emulatorHost = '127.0.0.1';
const databasePort = 9200;
const authPort = 9299;
const origin = 'http://127.0.0.1:5178';
const fixture = JSON.parse(readFileSync(new URL('./fixtures/chocadeiras.json', import.meta.url), 'utf8'));
const ids = Object.keys(fixture.CHOCADEIRAS);
const rules = readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

process.env.FIREBASE_DATABASE_URL = `http://${emulatorHost}:${databasePort}?ns=${projectId}`;
process.env.FIREBASE_DATABASE_EMULATOR_HOST = `${emulatorHost}:${databasePort}`;
process.env.FIREBASE_AUTH_EMULATOR_HOST = `${emulatorHost}:${authPort}`;
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  project_id: projectId,
  private_key_id: 'activation-emulator-test',
  private_key: privateKey,
  client_email: `firebase-adminsdk-test@${projectId}.iam.gserviceaccount.com`,
  client_id: '100000000000000000000',
  token_uri: 'https://oauth2.googleapis.com/token',
});
process.env.ALLOWED_ORIGINS = origin;

let database;
let testEnv;
let clientApp;
let clientAuth;
let clientDatabase;
let activationCodes;

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
    end() {
      return this;
    },
  };
}

async function call(handler, body, { ip = '192.0.2.10', method = 'POST' } = {}) {
  const response = createResponse();
  await handler({
    method,
    headers: { origin, 'x-forwarded-for': ip },
    body,
  }, response);
  return { status: response.statusCode, body: response.payload };
}

async function activate(id, pin, { token = activationCodes.get(id).token, ip } = {}) {
  return call(activationHandler, { token, pin, confirmPin: pin }, { ip });
}

function databaseWithTransactionHook(path, hook) {
  return {
    ref(referencePath) {
      const reference = database.ref(referencePath);
      if (referencePath !== path) return reference;
      return new Proxy(reference, {
        get(target, property) {
          if (property === 'transaction') {
            return async (...args) => {
              await hook(target);
              return target.transaction(...args);
            };
          }
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    },
  };
}

beforeAll(async () => {
  database = getAdminDatabase();
  testEnv = await initializeTestEnvironment({
    projectId,
    database: {
      host: emulatorHost,
      port: databasePort,
      rules,
    },
  });
  clientApp = initializeApp({
    apiKey: 'activation-emulator-test-key',
    authDomain: `${projectId}.firebaseapp.com`,
    databaseURL: `http://${emulatorHost}:${databasePort}?ns=${projectId}`,
    projectId,
    appId: '1:1234567890:web:activationtest',
  }, `activation-client-${process.pid}`);
  clientAuth = initializeAuth(clientApp, { persistence: [inMemoryPersistence] });
  connectAuthEmulator(clientAuth, `http://${emulatorHost}:${authPort}`, { disableWarnings: true });
  clientDatabase = getClientDatabase(clientApp);
  connectDatabaseEmulator(clientDatabase, emulatorHost, databasePort);
});

afterAll(async () => {
  await testEnv?.cleanup();
  if (clientApp) await deleteApp(clientApp);
});

beforeEach(async () => {
  if (clientAuth?.currentUser) await signOut(clientAuth);
  await database.ref().set(null);
  await database.ref('CHOCADEIRAS').set(fixture.CHOCADEIRAS);
  activationCodes = new Map();
  for (const id of ids) {
    activationCodes.set(id, await provisionActivationCode(database, { id }));
  }
});

describe('one-time chocadeira activation using only Firebase Emulator Suite', () => {
  it('reveals only the associated ID, activates, and stores neither raw PIN nor activation token', async () => {
    const { token } = activationCodes.get('CHOC-001');
    const pendingCredential = (await database.ref('ACCESS_CREDENTIALS/CHOC-001').get()).val();
    expect(pendingCredential.activationTokenHash).toMatch(/^[a-f\d]{64}$/i);
    expect(JSON.stringify(pendingCredential)).not.toContain(token);

    const info = await call(activationInfoHandler, { token });
    expect(info).toMatchObject({ status: 200, body: { chocadeiraId: 'CHOC-001' } });

    const result = await activate('CHOC-001', '73194628');
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body).toMatchObject({ chocadeiraId: 'CHOC-001' });
    expect(typeof result.body.customToken).toBe('string');

    const stored = (await database.ref('ACCESS_CREDENTIALS/CHOC-001').get()).val();
    expect(stored).toMatchObject({ active: true });
    expect(stored.salt).toMatch(/^[a-f\d]{32}$/i);
    expect(stored.pinHash).toMatch(/^[a-f\d]{128}$/i);
    expect(stored).not.toHaveProperty('activationTokenHash');
    expect(stored).not.toHaveProperty('activationExpiresAt');
    const databaseContents = JSON.stringify((await database.ref().get()).val());
    expect(databaseContents).not.toContain('73194628');
    expect(databaseContents).not.toContain(token);
  });

  it('rejects invalid activation tokens', async () => {
    const invalidToken = randomBytes(32).toString('base64url');
    const result = await call(activationInfoHandler, { token: invalidToken });
    expect(result.status).toBe(410);
    expect(result.body.error).toMatch(/inválido/);
  });

  it('reports an expired token and does not activate its chocadeira', async () => {
    const { token } = activationCodes.get('CHOC-001');
    await database.ref('ACCESS_CREDENTIALS/CHOC-001/activationExpiresAt').set(Date.now() - 1);
    const result = await call(activationInfoHandler, { token });
    expect(result.status).toBe(410);
    expect(result.body.error).toMatch(/expirou/);
    expect((await database.ref('ACCESS_CREDENTIALS/CHOC-001/active').get()).val()).toBe(false);
  });

  it('rejects activation after the credential expires before its transaction', async () => {
    const { token } = activationCodes.get('CHOC-001');
    let tokenIssued = false;
    const hookedDatabase = databaseWithTransactionHook(
      'ACCESS_CREDENTIALS/CHOC-001',
      (reference) => reference.child('activationExpiresAt').set(Date.now() - 1),
    );

    await expect(ativarPorToken({
      database: hookedDatabase,
      limiter: { consume: async () => true },
      async emitirToken() {
        tokenIssued = true;
        return 'unexpected-token';
      },
    }, {
      token,
      pin: '73194628',
      confirmPin: '73194628',
    })).rejects.toMatchObject({ statusCode: 410 });

    expect(tokenIssued).toBe(false);
    expect((await database.ref('ACCESS_CREDENTIALS/CHOC-001/active').get()).val()).toBe(false);
  });

  it('does not recreate a credential removed after validation', async () => {
    const { token } = activationCodes.get('CHOC-001');
    let tokenIssued = false;
    const hookedDatabase = databaseWithTransactionHook(
      'ACCESS_CREDENTIALS/CHOC-001',
      (reference) => reference.remove(),
    );

    await expect(ativarPorToken({
      database: hookedDatabase,
      limiter: { consume: async () => true },
      async emitirToken() {
        tokenIssued = true;
        return 'unexpected-token';
      },
    }, {
      token,
      pin: '73194628',
      confirmPin: '73194628',
    })).rejects.toMatchObject({ statusCode: 410 });

    expect(tokenIssued).toBe(false);
    expect((await database.ref('ACCESS_CREDENTIALS/CHOC-001').get()).val()).toBeNull();
  });

  it('does not activate a credential whose token is replaced after validation', async () => {
    const { token } = activationCodes.get('CHOC-001');
    const replacementToken = randomBytes(32).toString('base64url');
    const replacementTokenHash = hashActivationToken(replacementToken);
    let tokenIssued = false;
    const hookedDatabase = databaseWithTransactionHook(
      'ACCESS_CREDENTIALS/CHOC-001',
      (reference) => reference.update({
        activationTokenHash: replacementTokenHash,
        activationExpiresAt: Date.now() + 60_000,
      }),
    );

    await expect(ativarPorToken({
      database: hookedDatabase,
      limiter: { consume: async () => true },
      async emitirToken() {
        tokenIssued = true;
        return 'unexpected-token';
      },
    }, {
      token,
      pin: '73194628',
      confirmPin: '73194628',
    })).rejects.toMatchObject({ statusCode: 410 });

    const credential = (await database.ref('ACCESS_CREDENTIALS/CHOC-001').get()).val();
    expect(credential.activationTokenHash).toBe(replacementTokenHash);
    expect(credential.active).toBe(false);
    expect(tokenIssued).toBe(false);
  });

  it('refuses activation for a chocadeira that becomes inactive after provisioning', async () => {
    const { token } = activationCodes.get('ID_DA_CHOCADEIRA');
    await database.ref('CHOCADEIRAS/ID_DA_CHOCADEIRA/ativa').set(false);

    const result = await call(activationHandler, {
      token,
      pin: '73194628',
      confirmPin: '73194628',
    });

    expect(result.status).toBe(409);
    expect((await database.ref('ACCESS_CREDENTIALS/ID_DA_CHOCADEIRA/active').get()).val()).toBe(false);
  });

  it('rejects a used token and refuses to issue another activation code for an active chocadeira', async () => {
    const { token } = activationCodes.get('CHOC-001');
    expect((await activate('CHOC-001', '73194628')).status).toBe(200);
    expect((await call(activationInfoHandler, { token })).status).toBe(410);
    await expect(provisionActivationCode(database, { id: 'CHOC-001' }))
      .rejects.toMatchObject({ statusCode: 409 });
    await database.ref('ACCESS_CREDENTIALS/CHOC-001/active').set(false);
    await expect(provisionActivationCode(database, { id: 'CHOC-001' }))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  it('allows exactly one winner when two requests redeem the same token concurrently', async () => {
    const { token } = activationCodes.get('CHOC-001');
    const results = await Promise.all([
      call(activationHandler, { token, pin: '73194628', confirmPin: '73194628' }, { ip: '192.0.2.11' }),
      call(activationHandler, { token, pin: '86420975', confirmPin: '86420975' }, { ip: '192.0.2.12' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 410]);

    const credential = (await database.ref('ACCESS_CREDENTIALS/CHOC-001').get()).val();
    const acceptedPins = await Promise.all(['73194628', '86420975'].map((pin) => verificarHashPin(pin, credential)));
    expect(acceptedPins.filter(Boolean)).toHaveLength(1);
  });

  it('rejects mismatched confirmation and a PIN below the existing minimum', async () => {
    const { token } = activationCodes.get('CHOC-001');
    const mismatch = await call(activationHandler, {
      token,
      pin: '73194628',
      confirmPin: '73194629',
    }, { ip: '192.0.2.13' });
    expect(mismatch.status).toBe(400);

    const weakPin = await call(activationHandler, {
      token,
      pin: '12345',
      confirmPin: '12345',
    }, { ip: '192.0.2.14' });
    expect(weakPin.status).toBe(400);
    expect((await database.ref('ACCESS_CREDENTIALS/CHOC-001/active').get()).val()).toBe(false);
  });

  it('limits repeated attempts by both client IP and token hash', async () => {
    const invalidToken = randomBytes(32).toString('base64url');
    const results = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      results.push(await call(activationInfoHandler, { token: invalidToken }, { ip: '192.0.2.15' }));
    }
    expect(results.slice(0, 5).every((result) => result.status === 410)).toBe(true);
    expect(results[5].status).toBe(429);

    const { token } = activationCodes.get('CHOC-001');
    const tokenAttempts = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      tokenAttempts.push(await call(activationInfoHandler, { token }, {
        ip: `192.0.2.${30 + attempt}`,
      }));
    }
    expect(tokenAttempts.slice(0, 5).every((result) => result.status === 200)).toBe(true);
    expect(tokenAttempts[5].status).toBe(429);
  });

  it('cleans expired limits without deleting recent attempts or active blocks', async () => {
    const now = Date.now();
    const ipKey = (ip) => createHash('sha256').update(`ip:${ip}`).digest('hex');
    const blockedIp = '192.0.2.41';
    const recentIp = '192.0.2.42';
    await database.ref(`AUTH_ACTIVATION_LIMITS/${ipKey(blockedIp)}`).set({
      windowStartedAt: now - 30 * 60 * 1000,
      attempts: 5,
      blockedUntil: now + 60_000,
    });
    await database.ref(`AUTH_ACTIVATION_LIMITS/${ipKey(recentIp)}`).set({
      windowStartedAt: now - 14 * 60 * 1000,
      attempts: 2,
    });

    await limparLimitesExpirados(database);

    expect((await database.ref(`AUTH_ACTIVATION_LIMITS/${ipKey(blockedIp)}`).get()).val())
      .toMatchObject({ blockedUntil: now + 60_000, attempts: 5 });
    expect((await database.ref(`AUTH_ACTIVATION_LIMITS/${ipKey(recentIp)}`).get()).val())
      .toMatchObject({ windowStartedAt: now - 14 * 60 * 1000, attempts: 2 });
  });

  it('preserves new attempts when cleanup races with rate-limit consumption', async () => {
    const ip = '192.0.2.43';
    const tokenHash = hashActivationToken(randomBytes(32).toString('base64url'));
    const ipKey = createHash('sha256').update(`ip:${ip}`).digest('hex');
    await database.ref(`AUTH_ACTIVATION_LIMITS/${ipKey}`).set({
      windowStartedAt: Date.now() - 16 * 60 * 1000,
      attempts: 4,
    });

    const limiter = criarLimitadorAtivacao(database);
    const [cleaned, consumed] = await Promise.all([
      limparLimitesExpirados(database),
      limiter.consume(tokenHash, ip),
    ]);

    expect(cleaned).toBeUndefined();
    expect(consumed).toBe(true);
    expect((await database.ref(`AUTH_ACTIVATION_LIMITS/${ipKey}`).get()).val())
      .toMatchObject({ attempts: 1 });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      expect(await limiter.consume(tokenHash, ip)).toBe(true);
    }
    expect(await limiter.consume(tokenHash, ip)).toBe(false);
  });

  it('does not let a token caller choose a different chocadeira ID', async () => {
    const { token } = activationCodes.get('CHOC-001');
    const result = await call(activationHandler, {
      token,
      id: 'CHOC-002',
      pin: '73194628',
      confirmPin: '73194628',
    });
    expect(result.status).toBe(400);
    expect((await call(activationInfoHandler, { token }, { ip: '192.0.2.16' })).body.chocadeiraId)
      .toBe('CHOC-001');
    expect((await database.ref('ACCESS_CREDENTIALS/CHOC-002/active').get()).val()).toBe(false);
  });

  it('authenticates with the buyer-created PIN, supports logout/new sign-in, and isolates CHOC-001 from CHOC-002', async () => {
    const pin001 = '73194628';
    const pin002 = '86420975';
    expect((await activate('CHOC-001', pin001, { ip: '192.0.2.17' })).status).toBe(200);
    expect((await activate('CHOC-002', pin002, { ip: '192.0.2.18' })).status).toBe(200);

    const login001 = await call(loginHandler, { id: 'CHOC-001', pin: pin001 }, { ip: '192.0.2.19' });
    expect(login001.status).toBe(200);
    await signInWithCustomToken(clientAuth, login001.body.customToken);
    expect(clientAuth.currentUser.uid).toBe('CHOC-001');
    const own001 = await get(ref(clientDatabase, 'CHOCADEIRAS/CHOC-001/sensores'));
    expect(own001.val()).toEqual(fixture.CHOCADEIRAS['CHOC-001'].sensores);
    await assertFails(get(ref(clientDatabase, 'CHOCADEIRAS/CHOC-002/sensores')));
    const cycle001 = await get(ref(clientDatabase, 'CHOCADEIRAS/CHOC-001/ciclos/ativo'));
    expect(cycle001.val()).toEqual(fixture.CHOCADEIRAS['CHOC-001'].ciclos.ativo);
    await assertFails(get(ref(clientDatabase, 'CHOCADEIRAS/CHOC-002/ciclos/ativo')));

    await signOut(clientAuth);
    expect(clientAuth.currentUser).toBeNull();
    const login002 = await call(loginHandler, { id: 'CHOC-002', pin: pin002 }, { ip: '192.0.2.20' });
    expect(login002.status).toBe(200);
    await signInWithCustomToken(clientAuth, login002.body.customToken);
    expect(clientAuth.currentUser.uid).toBe('CHOC-002');
    const own002 = await get(ref(clientDatabase, 'CHOCADEIRAS/CHOC-002/sensores'));
    expect(own002.val()).toEqual(fixture.CHOCADEIRAS['CHOC-002'].sensores);
    await assertFails(get(ref(clientDatabase, 'CHOCADEIRAS/CHOC-001/sensores')));

  });
});
