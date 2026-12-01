import { afterEach, describe, expect, it, vi } from 'vitest';

const databaseMocks = vi.hoisted(() => ({
  get: vi.fn(),
  ref: vi.fn((_database, path) => ({ path })),
  update: vi.fn(),
}));

vi.mock('@firebase/database', () => databaseMocks);
vi.mock('./firebase', () => ({ db: {} }));

import { enviarLeituraSimulada } from './SimulacaoService';

afterEach(() => {
  vi.clearAllMocks();
});

describe('enviarLeituraSimulada', () => {
  it('sends valid numeric readings to the authenticated equipment path', async () => {
    databaseMocks.get.mockResolvedValue({ val: () => null });

    await enviarLeituraSimulada('CHOC-001', { temperatura: 37.5, umidade: 60 });

    expect(databaseMocks.update).toHaveBeenCalledWith(
      { path: 'CHOCADEIRAS/CHOC-001/sensores' },
      { temperatura: 37.5, umidade: 60 }
    );
  });

  it.each([
    { temperatura: 10_000_000, umidade: 60 },
    { temperatura: 37.5, umidade: 101 },
    { temperatura: '37.5', umidade: 60 },
    { temperatura: null, umidade: 60 },
    { temperatura: true, umidade: 60 },
  ])('blocks direct invalid service calls before Firebase update (%o)', async (leitura) => {
    databaseMocks.get.mockResolvedValue({ val: () => null });

    await expect(enviarLeituraSimulada('CHOC-001', leitura)).rejects.toThrow();

    expect(databaseMocks.update).not.toHaveBeenCalled();
  });
});
