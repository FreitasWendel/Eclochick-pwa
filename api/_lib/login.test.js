import { beforeAll, describe, expect, it, vi } from 'vitest';
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { autenticarPorPin, LoginError } from './login.js';
import { criarHashPin } from './pin.js';

const dadosTeste = JSON.parse(readFileSync(new URL('../../tests/fixtures/chocadeiras.json', import.meta.url), 'utf8'));
const chocadeirasTeste = dadosTeste.CHOCADEIRAS;
const idsTeste = Object.keys(chocadeirasTeste);
const pinsTeste = new Map();
const credenciaisTeste = new Map();

describe('autenticarPorPin', () => {
  let credencial;

  beforeAll(async () => {
    credencial = { ...(await criarHashPin('01234567')), active: true };
    const pinsUsados = new Set();
    for (const id of idsTeste) {
      let pin;
      do {
        pin = String(randomInt(10000000, 100000000));
      } while (pinsUsados.has(pin));
      pinsUsados.add(pin);
      pinsTeste.set(id, pin);
      credenciaisTeste.set(id, { ...(await criarHashPin(pin)), active: true });
    }
  });

  function criarDependencias(overrides = {}) {
    return {
      limiter: {
        consume: vi.fn().mockResolvedValue(true),
        limpar: vi.fn().mockResolvedValue(undefined),
      },
      obterEquipamento: vi.fn().mockResolvedValue({}),
      obterCredencial: vi.fn().mockResolvedValue(credencial),
      emitirToken: vi.fn().mockResolvedValue('custom-token'),
      ...overrides,
    };
  }

  it('emite um token para ID e PIN corretos', async () => {
    const dependencies = criarDependencias();

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-001',
      pin: '01234567',
      ip: '192.0.2.1',
    })).resolves.toBe('custom-token');
    expect(dependencies.emitirToken).toHaveBeenCalledWith('CHOC-001', 0);
    expect(dependencies.limiter.limpar).toHaveBeenCalledWith('CHOC-001', '192.0.2.1', true);
  });

  it('rejeita PIN incorreto sem emitir token', async () => {
    const dependencies = criarDependencias();

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-001',
      pin: '99999999',
    })).rejects.toMatchObject({ statusCode: 401 });
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });

  it('rejeita ID inexistente', async () => {
    const dependencies = criarDependencias({
      obterEquipamento: vi.fn().mockResolvedValue(null),
    });

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-404',
      pin: '01234567',
    })).rejects.toBeInstanceOf(LoginError);
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });

  it.each(['ativa', 'active'])('rejeita equipamento com %s explicitamente falso', async (campoAtivo) => {
    const dependencies = criarDependencias({
      obterEquipamento: vi.fn().mockResolvedValue({ [campoAtivo]: false }),
    });

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-001',
      pin: '01234567',
    })).rejects.toMatchObject({ statusCode: 401 });
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });

  it('rejeita chocadeira desativada', async () => {
    const dependencies = criarDependencias({
      obterCredencial: vi.fn().mockResolvedValue({ ...credencial, active: false }),
    });

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-001',
      pin: '01234567',
    })).rejects.toMatchObject({ statusCode: 401 });
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });

  it('bloqueia o login quando o limite de tentativas foi excedido', async () => {
    const dependencies = criarDependencias({
      limiter: {
        consume: vi.fn().mockResolvedValue(false),
        limpar: vi.fn(),
      },
    });

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-001',
      pin: '01234567',
    })).rejects.toMatchObject({ statusCode: 429 });
    expect(dependencies.obterCredencial).toHaveBeenCalledWith('CHOC-001');
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });

  it('não autentica somente com o ID, sem PIN', async () => {
    const dependencies = criarDependencias();

    await expect(autenticarPorPin(dependencies, {
      id: 'CHOC-001',
    })).rejects.toMatchObject({ statusCode: 400 });
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });

  it.each(idsTeste)('autentica a estrutura de teste de %s sem exigir campos opcionais', async (id) => {
    const dependencies = criarDependencias({
      obterEquipamento: vi.fn().mockResolvedValue(chocadeirasTeste[id]),
      obterCredencial: vi.fn().mockResolvedValue(credenciaisTeste.get(id)),
      emitirToken: vi.fn().mockResolvedValue(`token:${id}`),
    });

    await expect(autenticarPorPin(dependencies, {
      id,
      pin: pinsTeste.get(id),
    })).resolves.toBe(`token:${id}`);
    expect(dependencies.emitirToken).toHaveBeenCalledWith(id, 0);
  });

  it.each(idsTeste)('não aceita o PIN de outro equipamento ao autenticar %s', async (id) => {
    const outroId = idsTeste.find((candidato) => candidato !== id);
    const dependencies = criarDependencias({
      obterEquipamento: vi.fn().mockResolvedValue(chocadeirasTeste[id]),
      obterCredencial: vi.fn().mockResolvedValue(credenciaisTeste.get(id)),
    });

    await expect(autenticarPorPin(dependencies, {
      id,
      pin: pinsTeste.get(outroId),
    })).rejects.toMatchObject({ statusCode: 401 });
    expect(dependencies.emitirToken).not.toHaveBeenCalled();
  });
});
