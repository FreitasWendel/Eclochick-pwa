import { autenticarComCustomToken, getAuthApiUrl } from './authService';

export function extrairTokenAtivacaoDoFragmento(hash) {
  return new URLSearchParams(String(hash || '').replace(/^#/, '')).get('token') || '';
}

async function postActivation(endpoint, payload) {
  const response = await fetch(getAuthApiUrl(endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível validar o código de ativação.');
  }
  return result;
}

export async function consultarAtivacao(token) {
  const result = await postActivation('activation-info', { token });
  if (typeof result.chocadeiraId !== 'string' || !Number.isSafeInteger(result.expiresAt)) {
    throw new Error('Resposta inválida do serviço de ativação.');
  }
  return result;
}

export async function ativarChocadeira(token, pin, confirmPin) {
  const result = await postActivation('activate', { token, pin, confirmPin });
  if (typeof result.chocadeiraId !== 'string' || typeof result.customToken !== 'string') {
    throw new Error('Resposta inválida do serviço de ativação.');
  }
  await autenticarComCustomToken(result.customToken, result.chocadeiraId);
  return result.chocadeiraId;
}
