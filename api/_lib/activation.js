import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { PIN_PATTERN, criarHashPin } from './pin.js';

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_TTL_MS = 5 * 60 * 1000;
const MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 5;
const RATE_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const RATE_CLEANUP_BATCH_SIZE = 100;
const rateCleanupStates = new WeakMap();

export class ActivationError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function hashActivationToken(token) {
  return createHash('sha256').update(`eclochick-activation-v1:${token}`).digest('hex');
}

function isValidToken(token) {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return false;
  return Buffer.from(token, 'base64url').length === TOKEN_BYTES
    && Buffer.from(token, 'base64url').toString('base64url') === token;
}

function hashesMatch(left, right) {
  if (!/^[a-f\d]{64}$/i.test(left || '') || !/^[a-f\d]{64}$/i.test(right || '')) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

function validarId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id);
}

function possuiHashDePin(credential) {
  return typeof credential?.pinHash === 'string' || typeof credential?.salt === 'string';
}

function chaveLimite(tipo, valor) {
  return createHash('sha256').update(`${tipo}:${valor}`).digest('hex');
}

export async function limparLimitesExpirados(database, agora = Date.now()) {
  const expirados = await database.ref('AUTH_ACTIVATION_LIMITS')
    .orderByChild('windowStartedAt')
    .endAt(agora - RATE_WINDOW_MS)
    .limitToFirst(RATE_CLEANUP_BATCH_SIZE)
    .get();
  const remocoes = [];

  expirados.forEach((child) => {
    const ref = database.ref(`AUTH_ACTIVATION_LIMITS/${child.key}`);
    remocoes.push(ref.transaction((atual) => {
      const agoraTransacao = Date.now();
      if (
        !Number.isFinite(atual?.windowStartedAt)
        || agoraTransacao - atual.windowStartedAt < RATE_WINDOW_MS
        || atual.blockedUntil > agoraTransacao
      ) return;
      return null;
    }, undefined, false));
  });

  await Promise.all(remocoes);
}

async function limparLimitesPeriodicamente(database) {
  let state = rateCleanupStates.get(database);
  if (!state) {
    state = { nextRunAt: 0, pending: null };
    rateCleanupStates.set(database, state);
  }
  if (state.pending) return state.pending;

  const agora = Date.now();
  if (agora < state.nextRunAt) return;
  state.nextRunAt = agora + RATE_CLEANUP_INTERVAL_MS;
  state.pending = limparLimitesExpirados(database, agora)
    .catch((error) => {
      state.nextRunAt = 0;
      throw error;
    })
    .finally(() => {
      state.pending = null;
    });
  return state.pending;
}

export function criarLimitadorAtivacao(database) {
  async function consumirChave(chave) {
    const ref = database.ref(`AUTH_ACTIVATION_LIMITS/${chave}`);
    const agora = Date.now();
    const resultado = await ref.transaction((atual) => {
      if (atual?.blockedUntil > agora) return;
      if (!atual || agora - atual.windowStartedAt >= RATE_WINDOW_MS) {
        return { windowStartedAt: agora, attempts: 1 };
      }
      if (atual.attempts >= RATE_MAX_ATTEMPTS) {
        return { ...atual, blockedUntil: agora + RATE_WINDOW_MS };
      }
      return { ...atual, attempts: atual.attempts + 1 };
    }, undefined, false);

    const valor = resultado.snapshot?.val();
    return resultado.committed && (!valor?.blockedUntil || valor.blockedUntil <= agora);
  }

  return {
    async consume(tokenHash, ip) {
      await limparLimitesPeriodicamente(database);
      const byIp = await consumirChave(chaveLimite('ip', ip || 'unknown'));
      if (!byIp) return false;
      return consumirChave(chaveLimite('token', tokenHash));
    },
  };
}

export async function provisionActivationCode(database, { id, ttlMs = DEFAULT_TTL_MS } = {}) {
  if (!validarId(id)) throw new ActivationError('Informe um ID de chocadeira válido.', 400);
  if (!Number.isSafeInteger(ttlMs) || ttlMs < MIN_TTL_MS || ttlMs > MAX_TTL_MS) {
    throw new ActivationError('A validade do código de ativação é inválida.', 400);
  }

  const equipamento = (await database.ref(`CHOCADEIRAS/${id}`).get()).val();
  if (equipamento == null) throw new ActivationError('A chocadeira não existe.', 404);
  if (equipamento.ativa === false || equipamento.active === false) {
    throw new ActivationError('A chocadeira está desativada.', 409);
  }

  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const tokenHash = hashActivationToken(token);
  const now = Date.now();
  const expiresAt = now + ttlMs;
  const credentialRef = database.ref(`ACCESS_CREDENTIALS/${id}`);
  const result = await credentialRef.transaction((current) => {
    if (current?.active === true || possuiHashDePin(current)) return;
    if (
      current?.activationTokenHash
      && current.activationExpiresAt > now
    ) return;
    return {
      active: false,
      activationTokenHash: tokenHash,
      activationExpiresAt: expiresAt,
      updatedAt: new Date(now).toISOString(),
    };
  }, undefined, false);

  if (!result.committed) {
    const current = result.snapshot?.val();
    if (current?.active === true || possuiHashDePin(current)) {
      throw new ActivationError('A chocadeira já foi ativada.', 409);
    }
    throw new ActivationError('Já existe um código de ativação válido para esta chocadeira.', 409);
  }

  return { id, token, expiresAt };
}

async function findCredentialByTokenHash(database, tokenHash) {
  const snapshot = await database.ref('ACCESS_CREDENTIALS')
    .orderByChild('activationTokenHash')
    .equalTo(tokenHash)
    .limitToFirst(2)
    .get();

  const matches = [];
  snapshot.forEach((child) => {
    matches.push({ id: child.key, credential: child.val() });
    return matches.length < 2;
  });

  if (matches.length !== 1 || !validarId(matches[0]?.id)) {
    throw new ActivationError('Código inválido, expirado ou já utilizado.', 410);
  }
  return matches[0];
}

async function validatePendingActivation(database, tokenHash) {
  const { id, credential } = await findCredentialByTokenHash(database, tokenHash);
  if (
    credential.active === true
    || possuiHashDePin(credential)
    || !hashesMatch(credential.activationTokenHash, tokenHash)
  ) {
    throw new ActivationError('Código inválido, expirado ou já utilizado.', 410);
  }
  if (!Number.isSafeInteger(credential.activationExpiresAt) || credential.activationExpiresAt <= Date.now()) {
    throw new ActivationError('Este código de ativação expirou. Solicite um novo QR Code.', 410);
  }

  const equipamento = (await database.ref(`CHOCADEIRAS/${id}`).get()).val();
  if (
    equipamento == null
    || equipamento.ativa === false
    || equipamento.active === false
  ) {
    throw new ActivationError('Esta chocadeira não está disponível para ativação.', 409);
  }
  return { id, credential };
}

export async function obterDadosAtivacao({ database, limiter }, { token, ip }) {
  if (!isValidToken(token)) {
    throw new ActivationError('Código inválido, expirado ou já utilizado.', 410);
  }
  const tokenHash = hashActivationToken(token);
  if (!await limiter.consume(tokenHash, ip)) {
    throw new ActivationError('Muitas tentativas. Aguarde antes de tentar novamente.', 429);
  }

  const { id, credential } = await validatePendingActivation(database, tokenHash);
  return { chocadeiraId: id, expiresAt: credential.activationExpiresAt };
}

export async function ativarPorToken(dependencies, { token, pin, confirmPin, ip }) {
  if (!isValidToken(token)) {
    throw new ActivationError('Código inválido, expirado ou já utilizado.', 410);
  }
  const tokenHash = hashActivationToken(token);
  if (!await dependencies.limiter.consume(tokenHash, ip)) {
    throw new ActivationError('Muitas tentativas. Aguarde antes de tentar novamente.', 429);
  }
  if (typeof pin !== 'string' || typeof confirmPin !== 'string' || pin !== confirmPin) {
    throw new ActivationError('Os PINs não conferem.', 400);
  }
  if (!PIN_PATTERN.test(pin)) {
    throw new ActivationError('O PIN deve conter de 8 a 12 dígitos.', 400);
  }

  const { id, credential } = await validatePendingActivation(dependencies.database, tokenHash);
  const pinHash = await criarHashPin(pin);
  const credentialRef = dependencies.database.ref(`ACCESS_CREDENTIALS/${id}`);
  let listener;
  const beforeTransaction = await new Promise((resolve, reject) => {
    let receivedInitialValue = false;
    listener = (snapshot) => {
      if (!receivedInitialValue) {
        receivedInitialValue = true;
        resolve(snapshot.val());
      }
    };
    const onCancel = (error) => {
      credentialRef.off('value', listener);
      reject(error);
    };
    credentialRef.on('value', listener, onCancel);
  });
  let transaction;
  try {
    if (
      !beforeTransaction
      || beforeTransaction.active === true
      || possuiHashDePin(beforeTransaction)
      || !hashesMatch(beforeTransaction.activationTokenHash, tokenHash)
      || beforeTransaction.activationExpiresAt !== credential.activationExpiresAt
      || beforeTransaction.activationExpiresAt <= Date.now()
    ) {
      throw new ActivationError('Código inválido, expirado ou já utilizado.', 410);
    }

    transaction = await credentialRef.transaction((current) => {
      if (!current || current.active === true || possuiHashDePin(current)) return;
      if (!hashesMatch(current.activationTokenHash, tokenHash)) return;
      if (
        current.activationExpiresAt !== credential.activationExpiresAt
        || current.activationExpiresAt <= Date.now()
      ) return;
      return {
        ...pinHash,
        active: true,
        credentialVersion: 1,
        updatedAt: new Date().toISOString(),
      };
    }, undefined, false);
  } finally {
    credentialRef.off('value', listener);
  }

  if (!transaction.committed) {
    const current = transaction.snapshot?.val();
    if (current?.active === true) {
      throw new ActivationError('Este código já foi utilizado.', 410);
    }
    if (current?.activationExpiresAt <= Date.now()) {
      throw new ActivationError('Este código de ativação expirou. Solicite um novo QR Code.', 410);
    }
    throw new ActivationError('Código inválido, expirado ou já utilizado.', 410);
  }

  const customToken = await dependencies.emitirToken(id, 1);
  return { chocadeiraId: id, customToken };
}
