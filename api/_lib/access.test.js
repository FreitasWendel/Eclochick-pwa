import { describe, expect, it } from 'vitest';
import { tokenAutorizaChocadeira, validarUrlBancoSimulador } from './access.js';

describe('tokenAutorizaChocadeira', () => {
  it('authorizes only the incubator bound to UID, custom claim, active credential and matching version', () => {
    expect(tokenAutorizaChocadeira({
      uid: 'CHOC-001',
      chocadeiraId: 'CHOC-001',
      credentialVersion: 1,
    }, 'CHOC-001', {
      active: true,
      credentialVersion: 1,
    })).toBe(true);

    expect(tokenAutorizaChocadeira({
      uid: 'CHOC-001',
      chocadeiraId: 'CHOC-002',
      credentialVersion: 1,
    }, 'CHOC-001', {
      active: true,
      credentialVersion: 1,
    })).toBe(false);

    expect(tokenAutorizaChocadeira({
      uid: 'CHOC-001',
      chocadeiraId: 'CHOC-001',
      credentialVersion: 1,
    }, 'CHOC-001', {
      active: false,
      credentialVersion: 1,
    })).toBe(false);

    expect(tokenAutorizaChocadeira({
      uid: 'CHOC-001',
      chocadeiraId: 'CHOC-001',
      credentialVersion: 1,
    }, 'CHOC-001', {
      active: true,
      credentialVersion: 2,
    })).toBe(false);
  });
});

describe('validarUrlBancoSimulador', () => {
  it('refuses to point the simulator at the production database', () => {
    expect(validarUrlBancoSimulador(
      'https://projeto-senai-3d6bb-default-rtdb.firebaseio.com',
      'https://projeto-senai-3d6bb-default-rtdb.firebaseio.com'
    )).toBeNull();

    expect(validarUrlBancoSimulador(
      'https://projeto-senai-3d6bb-default-rtdb.firebaseio.com',
      'https://projeto-senai-simulador-default-rtdb.firebaseio.com'
    )).toBe('https://projeto-senai-simulador-default-rtdb.firebaseio.com');
  });
});
