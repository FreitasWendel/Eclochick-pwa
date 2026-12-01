import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { criarUrlAtivacao } from './activationUrl.js';

vi.mock('../../src/services/authService.js', () => ({
  autenticarComCustomToken: vi.fn(),
  getAuthApiUrl: vi.fn(),
}));

import { extrairTokenAtivacaoDoFragmento } from '../../src/services/activationService.js';

const provisioners = [
  ['production', new URL('../provision-activation.js', import.meta.url)],
  ['emulator', new URL('../provision-activation-emulator.js', import.meta.url)],
];

describe('criarUrlAtivacao', () => {
  it('coloca o token no fragmento sem enviá-lo na query da URL', () => {
    const token = 'A'.repeat(43);
    const url = criarUrlAtivacao(
      new URL('https://eclochick.example/activate'),
      token
    );

    expect(url.search).toBe('');
    expect(new URLSearchParams(url.hash.slice(1)).get('token')).toBe(token);
    expect(extrairTokenAtivacaoDoFragmento(url.hash)).toBe(token);
  });

  it('recusa query preexistente e tokens fora do formato', () => {
    expect(() => criarUrlAtivacao(
      new URL('https://eclochick.example/activate?token=old'),
      'A'.repeat(43)
    )).toThrow('URL ou token de ativação inválido.');
    expect(() => criarUrlAtivacao(
      new URL('https://eclochick.example/activate'),
      'too-short'
    )).toThrow('URL ou token de ativação inválido.');
  });

  it.each(provisioners)('%s provisioner uses the fragment URL helper', (_, scriptUrl) => {
    const source = readFileSync(scriptUrl, 'utf8');

    expect(source).toContain("import { criarUrlAtivacao } from './_lib/activationUrl.js';");
    expect(source).toContain('const activationUrl = criarUrlAtivacao(baseUrl, token);');
    expect(source).toContain('writeActivationQr(id, activationUrl)');
    expect(source).not.toContain("baseUrl.searchParams.set('token', token)");
  });
});
