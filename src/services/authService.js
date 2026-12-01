import { getIdTokenResult, signInWithCustomToken, signOut } from '@firebase/auth';
import { auth } from './firebase';
import { validarChocadeiraId } from './ChocadeiraService';

export function getAuthApiUrl(endpoint = 'login') {
  if (!['login', 'activation-info', 'activate'].includes(endpoint)) {
    throw new Error('Endpoint de autenticação inválido.');
  }
  const url = import.meta.env.VITE_AUTH_API_URL;
  if (!url) {
    throw new Error('O serviço de autenticação não está configurado.');
  }
  if (endpoint === 'login') return url;
  if (!/\/login(?=$|[?#])/.test(url)) {
    throw new Error('A URL do serviço de autenticação deve terminar em /login.');
  }
  return url.replace(/\/login(?=$|[?#])/, `/${endpoint}`);
}

export async function obterChocadeiraDaSessao(user) {
  if (!user || !validarChocadeiraId(user.uid)) return null;

  const { claims } = await getIdTokenResult(user);
  const chocadeiraId = claims.chocadeiraId;
  return chocadeiraId === user.uid && validarChocadeiraId(chocadeiraId)
    ? chocadeiraId
    : null;
}

export async function autenticarComCustomToken(customToken, expectedId) {
  const { user } = await signInWithCustomToken(auth, customToken);
  const chocadeiraId = await obterChocadeiraDaSessao(user);
  if (chocadeiraId !== expectedId) {
    await signOut(auth);
    throw new Error('A identidade autenticada não corresponde à chocadeira informada.');
  }
  return chocadeiraId;
}

export async function autenticarChocadeira(id, pin) {
  const authApiUrl = getAuthApiUrl();
  let response;
  try {
    response = await fetch(authApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, pin }),
    });
  } catch {
    throw new Error(
      'Não foi possível conectar à API de autenticação. Verifique se o backend está em execução e tente novamente.'
    );
  }
  const resultado = await response.json().catch(() => ({}));

  if (!response.ok || typeof resultado.customToken !== 'string') {
    throw new Error(resultado.error || 'Não foi possível autenticar. Verifique o ID e o PIN.');
  }

  return autenticarComCustomToken(resultado.customToken, id);
}

export function encerrarSessao() {
  return signOut(auth);
}
