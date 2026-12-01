import { getAdminAuth, getAdminDatabase, getAllowedOrigins } from './_lib/firebaseAdmin.js';
import { tokenAutorizaChocadeira, validarUrlBancoSimulador } from './_lib/access.js';
import {
  obterLimitesOperacionaisLeitura,
  validarLeituraSensor,
} from '../src/utils/validacaoLeitura.js';
import process from 'node:process';

function responderCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!getAllowedOrigins().includes(origin)) return false;

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

function obterToken(req) {
  const authorization = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  return match?.[1] || null;
}

function simuladorDatabaseUrl() {
  return validarUrlBancoSimulador(
    process.env.FIREBASE_DATABASE_URL,
    process.env.SIMULATOR_DATABASE_URL
  );
}

function validarId(id) {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(String(id || ''));
}

export default async function handler(req, res) {
  if (!responderCors(req, res)) {
    return res.status(403).json({ error: 'Origem não permitida.' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const databaseURL = simuladorDatabaseUrl();
  if (!databaseURL) {
    return res.status(404).json({ error: 'A simulação não está habilitada neste ambiente.' });
  }

  try {
    const token = obterToken(req);
    if (!token) return res.status(401).json({ error: 'Autenticação obrigatória.' });
    const decodedToken = await getAdminAuth().verifyIdToken(token, true);

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: 'Corpo JSON inválido.' });
      }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Corpo JSON inválido.' });
    }
    const id = String(body?.chocadeiraId || '').trim();
    if (!validarId(id)) {
      return res.status(403).json({ error: 'Acesso negado à chocadeira solicitada.' });
    }
    const credential = (await getAdminDatabase()
      .ref(`ACCESS_CREDENTIALS/${id}`)
      .get()).val();
    if (!tokenAutorizaChocadeira(decodedToken, id, credential)) {
      return res.status(403).json({ error: 'Acesso negado à chocadeira solicitada.' });
    }

    const database = getAdminDatabase({ name: 'simulador', databaseURL });
    const baseRef = database.ref(`CHOCADEIRAS/${id}`);

    if (body.temperatura !== undefined || body.umidade !== undefined) {
      const cicloSnapshot = await baseRef.child('ciclos/ativo').get();
      const limites = obterLimitesOperacionaisLeitura(cicloSnapshot.val());
      const leitura = { temperatura: body.temperatura, umidade: body.umidade };
      const erros = validarLeituraSensor(leitura, limites);
      if (erros.length) {
        return res.status(400).json({ error: erros.join(' ') });
      }
      await baseRef.child('sensores').update(leitura);
    }

    if (body.conectado !== undefined) {
      if (typeof body.conectado !== 'boolean') {
        return res.status(400).json({ error: 'O status conectado deve ser booleano.' });
      }
      await baseRef.child('status').update({ conectado: body.conectado });
    }

    if (body.fastForward !== undefined || body.definirDiaCiclo !== undefined) {
      const cicloRef = baseRef.child('ciclos/ativo');
      const cicloSnapshot = await cicloRef.get();
      const ciclo = cicloSnapshot.val();
      if (!ciclo?.data_inicio) {
        return res.status(400).json({ error: 'Nenhum ciclo ativo para simular fast-forward.' });
      }

      let novaDataInicio = new Date(ciclo.data_inicio);
      if (body.definirDiaCiclo !== undefined) {
        const diaAlvo = Number(body.definirDiaCiclo);
        if (!Number.isInteger(diaAlvo) || diaAlvo < 1) {
          return res.status(400).json({ error: 'definirDiaCiclo deve ser um número inteiro >= 1.' });
        }
        novaDataInicio = new Date(Date.now() - (diaAlvo - 1) * 24 * 60 * 60 * 1000 - 60 * 1000);
      } else {
        const dias = Number(body.fastForward?.dias || 0);
        const horas = Number(body.fastForward?.horas || 0);
        if (!Number.isFinite(dias) || !Number.isFinite(horas) || dias < 0 || horas < 0 || dias + horas === 0) {
          return res.status(400).json({ error: 'fastForward.dias/horas inválidos.' });
        }
        novaDataInicio = new Date(novaDataInicio.getTime() - (dias * 24 + horas) * 60 * 60 * 1000);
      }

      if (Number.isNaN(novaDataInicio.getTime())) {
        return res.status(400).json({ error: 'A data de início do ciclo é inválida.' });
      }
      await cicloRef.update({ data_inicio: novaDataInicio.toISOString() });
      return res.status(200).json({ success: true, data_inicio: novaDataInicio.toISOString() });
    }

    return res.status(200).json({ success: true, message: 'Simulação aplicada.' });
  } catch (error) {
    if ([
      'auth/id-token-expired',
      'auth/argument-error',
      'auth/invalid-id-token',
      'auth/id-token-revoked',
      'auth/user-disabled',
      'auth/invalid-credential',
    ].includes(error?.code)) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    }
    console.error('Erro na API de simulação:', error);
    return res.status(500).json({ error: 'Erro interno ao aplicar a simulação.' });
  }
}
