import { getAdminAuth, getAdminDatabase } from '../_lib/firebaseAdmin.js';
import { ActivationError, ativarPorToken, criarLimitadorAtivacao } from '../_lib/activation.js';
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
  const camposPermitidos = new Set(['token', 'pin', 'confirmPin']);
  if (!body || Object.keys(body).some((key) => !camposPermitidos.has(key))) {
    return res.status(400).json({ error: 'Corpo JSON inválido.' });
  }

  try {
    const database = getAdminDatabase();
    const resultado = await ativarPorToken({
      database,
      limiter: criarLimitadorAtivacao(database),
      emitirToken(id, credentialVersion) {
        return getAdminAuth().createCustomToken(id, { chocadeiraId: id, credentialVersion });
      },
    }, {
      token: body.token,
      pin: body.pin,
      confirmPin: body.confirmPin,
      ip: obterIp(req),
    });
    return res.status(200).json(resultado);
  } catch (error) {
    if (error instanceof ActivationError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('Falha ao ativar chocadeira:', error);
    return res.status(500).json({ error: 'Não foi possível concluir a ativação.' });
  }
}
