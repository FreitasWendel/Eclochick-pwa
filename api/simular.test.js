import { beforeEach, describe, expect, it, vi } from 'vitest';
import process from 'node:process';

const mocks = vi.hoisted(() => ({
  getCycle: vi.fn(),
  getCredential: vi.fn(),
  updateSensors: vi.fn(),
  verifyIdToken: vi.fn(),
  allowedOrigins: ['https://app.example'],
}));

vi.mock('./_lib/firebaseAdmin.js', () => ({
  getAdminAuth: () => ({ verifyIdToken: mocks.verifyIdToken }),
  getAdminDatabase: (options) => {
    if (!options) {
      return { ref: () => ({ get: mocks.getCredential }) };
    }

    return {
      ref: () => ({
        child: (path) => {
          if (path === 'ciclos/ativo') return { get: mocks.getCycle };
          if (path === 'sensores') return { update: mocks.updateSensors };
          throw new Error(`Unexpected simulator path: ${path}`);
        },
      }),
    };
  },
  getAllowedOrigins: () => mocks.allowedOrigins,
}));

import handler from './simular.js';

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

async function call(body) {
  const response = createResponse();
  await handler({
    method: 'POST',
    headers: {
      origin: 'https://app.example',
      authorization: 'Bearer test-id-token',
    },
    body,
  }, response);
  return response;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.FIREBASE_DATABASE_URL = 'https://production.example';
  process.env.SIMULATOR_DATABASE_URL = 'https://simulator.example';
  mocks.getCredential.mockResolvedValue({
    val: () => ({ active: true, credentialVersion: 1 }),
  });
  mocks.getCycle.mockResolvedValue({ val: () => null });
  mocks.verifyIdToken.mockResolvedValue({
    uid: 'CHOC-001',
    chocadeiraId: 'CHOC-001',
    credentialVersion: 1,
  });
});

describe('simulator API sensor validation', () => {
  it('accepts a valid reading and persists it', async () => {
    const response = await call({
      chocadeiraId: 'CHOC-001',
      temperatura: 37.5,
      umidade: 60,
    });

    expect(response.statusCode).toBe(200);
    expect(mocks.updateSensors).toHaveBeenCalledWith({ temperatura: 37.5, umidade: 60 });
  });

  it.each([
    { temperatura: 1_000_000, umidade: 60 },
    { temperatura: 10_000_000, umidade: 60 },
    { temperatura: 37.5, umidade: -1 },
    { temperatura: 37.5, umidade: 101 },
    { temperatura: NaN, umidade: 60 },
    { temperatura: Infinity, umidade: 60 },
    { temperatura: -Infinity, umidade: 60 },
    { temperatura: '', umidade: 60 },
    { temperatura: '37.5', umidade: 60 },
    { temperatura: null, umidade: 60 },
    { temperatura: true, umidade: 60 },
  ])('rejects invalid direct API readings without persistence (%o)', async (leitura) => {
    const response = await call({ chocadeiraId: 'CHOC-001', ...leitura });

    expect(response.statusCode).toBe(400);
    expect(mocks.updateSensors).not.toHaveBeenCalled();
  });

  it('applies the species and phase operational temperature range', async () => {
    mocks.getCycle.mockResolvedValue({
      val: () => ({ especie: 'pato', faseAtual: 'eclosao' }),
    });

    const response = await call({
      chocadeiraId: 'CHOC-001',
      temperatura: 37.5,
      umidade: 60,
    });

    expect(response.statusCode).toBe(400);
    expect(response.payload.error).toContain('36.5°C a 37°C');
    expect(mocks.updateSensors).not.toHaveBeenCalled();
  });
});
