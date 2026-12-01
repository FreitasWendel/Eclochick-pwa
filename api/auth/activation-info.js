import { getAdminDatabase } from '../_lib/firebaseAdmin.js';
import { ActivationError, criarLimitadorAtivacao, obterDadosAtivacao } from '../_lib/activation.js';
import { obterBodyJson, obterIp, responderCors } from '../_lib/http.js';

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
  if (!body || Object.keys(body).some((key) => key !== 'token')) {
    return res.status(400).json({ error: 'Corpo JSON inválido.' });
  }

  try {
    const database = getAdminDatabase();
    const resultado = await obterDadosAtivacao({
      database,
      limiter: criarLimitadorAtivacao(database),
    }, {
      token: body.token,
      ip: obterIp(req),
    });
    return res.status(200).json(resultado);
  } catch (error) {
    if (error instanceof ActivationError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('Falha ao validar código de ativação:', error);
    return res.status(500).json({ error: 'Não foi possível validar o código de ativação.' });
  }
}
