export function criarUrlAtivacao(baseUrl, token) {
  if (
    !(baseUrl instanceof URL)
    || baseUrl.search
    || typeof token !== 'string'
    || !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    throw new Error('URL ou token de ativação inválido.');
  }

  const url = new URL(baseUrl);
  url.hash = new URLSearchParams({ token }).toString();
  return url;
}
