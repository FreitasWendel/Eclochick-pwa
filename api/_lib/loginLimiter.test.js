import { describe, expect, it } from 'vitest';
import { criarLimitadorLogin, LOGIN_WINDOW_MS } from './loginLimiter.js';

function criarBancoFake() {
  const dados = new Map();
  return {
    dados,
    ref(caminho) {
      return {
        async transaction(fn) {
          const atual = dados.has(caminho) ? structuredClone(dados.get(caminho)) : null;
          const novo = fn(atual);
          if (novo === undefined) {
            return { committed: false, snapshot: { val: () => dados.get(caminho) ?? null } };
          }
          dados.set(caminho, novo);
          return { committed: true, snapshot: { val: () => novo } };
        },
        async remove() {
          dados.delete(caminho);
        },
      };
    },
  };
}

const limits = { ipId: 5, ip: 20, id: 50 };

describe('criarLimitadorLogin', () => {
  it('bloqueia um IP após 5 erros contra o mesmo ID', async () => {
    const limiter = criarLimitadorLogin(criarBancoFake(), { limits });
    for (let i = 0; i < 5; i += 1) {
      expect(await limiter.consume('CHOC-001', '198.51.100.1', true)).toBe(true);
    }
    expect(await limiter.consume('CHOC-001', '198.51.100.1', true)).toBe(false);
  });

  it('não impede o dono em outro IP quando um atacante é bloqueado', async () => {
    const limiter = criarLimitadorLogin(criarBancoFake(), { limits });
    for (let i = 0; i < 10; i += 1) {
      await limiter.consume('CHOC-001', '198.51.100.1', true);
    }
    expect(await limiter.consume('CHOC-001', '198.51.100.1', true)).toBe(false);
    expect(await limiter.consume('CHOC-001', '203.0.113.7', true)).toBe(true);
  });

  it('aplica teto global por ID contra ataque distribuído', async () => {
    const limiter = criarLimitadorLogin(criarBancoFake(), { limits });
    let permitidas = 0;
    for (let ip = 0; ip < 20; ip += 1) {
      for (let i = 0; i < 5; i += 1) {
        if (await limiter.consume('CHOC-001', `10.0.0.${ip}`, true)) permitidas += 1;
      }
    }
    expect(permitidas).toBe(50);
  });

  it('limita varredura de IDs a partir do mesmo IP', async () => {
    const limiter = criarLimitadorLogin(criarBancoFake(), { limits });
    let permitidas = 0;
    for (let i = 0; i < 30; i += 1) {
      if (await limiter.consume(`CHOC-${i}`, '198.51.100.9', false)) permitidas += 1;
    }
    expect(permitidas).toBe(20);
  });

  it('libera novamente depois que a janela expira', async () => {
    let agora = 1_000_000;
    const limiter = criarLimitadorLogin(criarBancoFake(), { limits, now: () => agora });
    for (let i = 0; i < 6; i += 1) await limiter.consume('CHOC-001', '198.51.100.1', true);
    expect(await limiter.consume('CHOC-001', '198.51.100.1', true)).toBe(false);
    agora += 2 * LOGIN_WINDOW_MS + 1;
    expect(await limiter.consume('CHOC-001', '198.51.100.1', true)).toBe(true);
  });

  it('no sucesso zera só o contador IP+ID', async () => {
    const banco = criarBancoFake();
    const limiter = criarLimitadorLogin(banco, { limits });
    await limiter.consume('CHOC-001', '198.51.100.1', true);
    expect(banco.dados.size).toBe(3);
    await limiter.limpar('CHOC-001', '198.51.100.1', true);
    expect(banco.dados.size).toBe(2);
  });
});
