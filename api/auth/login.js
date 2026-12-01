import { createHash } from 'node:crypto';
import { getAdminAuth, getAdminDatabase } from '../_lib/firebaseAdmin.js';
import { obterBodyJson, obterIp, responderCors } from '../_lib/http.js';
import { autenticarPorPin, LoginError } from '../_lib/login.js';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function chaveRateLimit(tipo, valor) {
  return createHash('sha256').update(`${tipo}:${valor}`).digest('hex');
}

function criarLimitador(database) {
  async function atualizar(chave, limpar = false) {
    const ref = database.ref(`AUTH_LOGIN_LIMITS/${chave}`);
    if (limpar) {
      await ref.remove();
      return true;
    }

    const agora = Date.now();
    const resultado = await ref.transaction((atual) => {
      if (atual?.blockedUntil > agora) return;
      if (!atual || agora - atual.windowStartedAt >= WINDOW_MS) {
        return { windowStartedAt: agora, attempts: 1 };
      }
      if (atual.attempts >= MAX_ATTEMPTS) {
        return { ...atual, blockedUntil: agora + WINDOW_MS };
      }
      return { ...atual, attempts: atual.attempts + 1 };
    }, undefined, false);

    const valor = resultado.snapshot?.val();
    return resultado.committed && (!valor?.blockedUntil || valor.blockedUntil <= agora);
  }

  return {
    async consume(id, ip, equipamentoExiste) {
      const byIp = await atualizar(chaveRateLimit('ip', ip || 'unknown'));
      if (!byIp) return false;
      if (!equipamentoExiste) return true;
      return atualizar(chaveRateLimit('id', id));
    },
    async limpar(id, ip, equipamentoExiste) {
      await Promise.all([
        equipamentoExiste ? atualizar(chaveRateLimit('id', id), true) : Promise.resolve(),
        atualizar(chaveRateLimit('ip', ip || 'unknown'), true),
      ]);
    },
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!responderCors(req, res)) {
    return res.status(403).json({ error: 'Origem não permitida.' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const body = obterBodyJson(req);
  if (!body) {
    return res.status(400).json({ error: 'Corpo JSON inválido.' });
  }

  try {
    const database = getAdminDatabase();
    const customToken = await autenticarPorPin({
      limiter: criarLimitador(database),
      async obterEquipamento(id) {
        const snapshot = await database.ref(`CHOCADEIRAS/${id}`).get();
        return snapshot.val();
      },
      async obterCredencial(id) {
        const snapshot = await database.ref(`ACCESS_CREDENTIALS/${id}`).get();
        return snapshot.val();
      },
      emitirToken(id, credentialVersion) {
        return getAdminAuth().createCustomToken(id, { chocadeiraId: id, credentialVersion });
      },
    }, {
      id: body.id,
      pin: body.pin,
      ip: obterIp(req),
    });

    return res.status(200).json({ customToken });
  } catch (error) {
    if (error instanceof LoginError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('Falha no endpoint de autenticação:', error);
    return res.status(500).json({ error: 'Não foi possível autenticar neste momento.' });
  }
}
