import { getAdminAuth, getAdminDatabase } from '../_lib/firebaseAdmin.js';
import { obterBodyJson, obterIp, responderCors } from '../_lib/http.js';
import { autenticarPorPin, LoginError } from '../_lib/login.js';
import { criarLimitadorLogin } from '../_lib/loginLimiter.js';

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
      limiter: criarLimitadorLogin(database),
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
