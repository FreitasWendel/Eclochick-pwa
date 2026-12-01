export const CHOCADEIRA_STORAGE_KEY = 'eclochick_chocadeira_id';
export const CHOCADEIRA_DEMONSTRACAO_ID = 'CHOC-001';

export function normalizarChocadeiraId(value) {
  return String(value ?? '').trim();
}

export function extrairChocadeiraIdDoQr(value) {
  const conteudo = normalizarChocadeiraId(value);
  const inicioQuery = conteudo.indexOf('?');
  if (inicioQuery === -1) return conteudo;

  const query = conteudo.slice(inicioQuery + 1).split('#', 1)[0];
  const id = new URLSearchParams(query).get('id');
  return id === null ? conteudo : normalizarChocadeiraId(id);
}

export function validarChocadeiraId(value) {
  const id = normalizarChocadeiraId(value);
  return id.length <= 128 && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id);
}

export function obterChocadeiraIdSalva() {
  if (typeof localStorage === 'undefined') return null;
  const savedId = normalizarChocadeiraId(localStorage.getItem(CHOCADEIRA_STORAGE_KEY));
  return validarChocadeiraId(savedId) ? savedId : null;
}

export function exigirChocadeiraId(value = obterChocadeiraIdSalva()) {
  const chocadeiraId = normalizarChocadeiraId(value);
  if (!validarChocadeiraId(chocadeiraId)) {
    throw new Error('ID da chocadeira inválido ou não informado.');
  }
  return chocadeiraId;
}

export function caminhoChocadeira(chocadeiraId, caminho = '') {
  const id = exigirChocadeiraId(chocadeiraId);
  const subcaminho = String(caminho).replace(/^\/+|\/+$/g, '');
  return subcaminho ? `CHOCADEIRAS/${id}/${subcaminho}` : `CHOCADEIRAS/${id}`;
}
