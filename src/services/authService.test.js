import { afterEach, describe, expect, it, vi } from 'vitest';

const { getIdTokenResult, signInWithCustomToken, signOut } = vi.hoisted(() => ({
  getIdTokenResult: vi.fn(),
  signInWithCustomToken: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@firebase/auth', () => ({
  getIdTokenResult,
  signInWithCustomToken,
  signOut,
}));
vi.mock('./firebase', () => ({ auth: {} }));

import { autenticarChocadeira, encerrarSessao, obterChocadeiraDaSessao } from './authService';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('authService', () => {
  it('só aceita sessão cujo UID e claim identificam a mesma chocadeira', async () => {
    getIdTokenResult.mockResolvedValue({ claims: { chocadeiraId: 'CHOC-002' } });

    await expect(obterChocadeiraDaSessao({ uid: 'CHOC-002' })).resolves.toBe('CHOC-002');
    await expect(obterChocadeiraDaSessao({ uid: 'CHOC-001' })).resolves.toBeNull();
  });

  it('troca o PIN validado pelo backend por sessão Firebase autenticada', async () => {
    vi.stubEnv('VITE_AUTH_API_URL', 'https://api.eclochick.example/api/auth/login');
    const user = { uid: 'CHOC-001' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ customToken: 'token-assinado' }),
    }));
    signInWithCustomToken.mockResolvedValue({ user });
    getIdTokenResult.mockResolvedValue({ claims: { chocadeiraId: 'CHOC-001' } });

    await expect(autenticarChocadeira('CHOC-001', '012345')).resolves.toBe('CHOC-001');
    expect(signInWithCustomToken).toHaveBeenCalledWith({}, 'token-assinado');
  });

  it('informa quando a API de autenticação está indisponível', async () => {
    vi.stubEnv('VITE_AUTH_API_URL', 'http://127.0.0.1:4342/api/auth/login');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(autenticarChocadeira('CHOC-001', '012345')).rejects.toThrow(
      'Não foi possível conectar à API de autenticação.'
    );
  });

  it('encerra a sessão se o token recebido autorizar outra chocadeira', async () => {
    vi.stubEnv('VITE_AUTH_API_URL', 'https://api.eclochick.example/api/auth/login');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ customToken: 'token-assinado' }),
    }));
    signInWithCustomToken.mockResolvedValue({ user: { uid: 'CHOC-002' } });
    getIdTokenResult.mockResolvedValue({ claims: { chocadeiraId: 'CHOC-002' } });
    signOut.mockResolvedValue(undefined);

    await expect(autenticarChocadeira('CHOC-001', '012345')).rejects.toThrow(
      'A identidade autenticada não corresponde à chocadeira informada.'
    );
    expect(signOut).toHaveBeenCalled();
  });

  it('encerra a sessão Firebase no logout', async () => {
    signOut.mockResolvedValue(undefined);

    await encerrarSessao();
    expect(signOut).toHaveBeenCalled();
  });
});
