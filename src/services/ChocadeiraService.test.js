import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  caminhoChocadeira,
  extrairChocadeiraIdDoQr,
  normalizarChocadeiraId,
  validarChocadeiraId,
} from './ChocadeiraService';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ChocadeiraService', () => {
  it('trims IDs without changing their case', () => {
    expect(normalizarChocadeiraId('  choc-001  ')).toBe('choc-001');
  });

  it('extracts the ID from an Eclochick QR URL or accepts a plain ID', () => {
    expect(extrairChocadeiraIdDoQr('https://eclochick.example/?id=Choc-001')).toBe('Choc-001');
    expect(extrairChocadeiraIdDoQr('  CHOC-001  ')).toBe('CHOC-001');
  });

  it('builds Firebase paths beneath the selected chocadeira', () => {
    expect(caminhoChocadeira('Choc-001', 'sensores')).toBe('CHOCADEIRAS/Choc-001/sensores');
  });

  it('rejects IDs that could escape their database node', () => {
    expect(validarChocadeiraId('CHOC/001')).toBe(false);
    expect(() => caminhoChocadeira('CHOC.001', 'sensores')).toThrow('ID da chocadeira inválido ou não informado.');
    expect(() => caminhoChocadeira()).toThrow('ID da chocadeira inválido ou não informado.');
  });

  it('accepts IDs within Firebase Auth UID length and rejects longer IDs', () => {
    expect(validarChocadeiraId('A'.repeat(128))).toBe(true);
    expect(validarChocadeiraId('A'.repeat(129))).toBe(false);
  });

  it('does not use a manually edited localStorage ID as a database path', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'CHOC-001' });
    expect(() => caminhoChocadeira()).toThrow('ID da chocadeira inválido ou não informado.');
  });
});
