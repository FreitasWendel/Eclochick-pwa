// api/simular.js

export default async function handler(req, res) {
  // Configuração de CORS para permitir chamadas de qualquer lugar (útil para testes)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido. Use POST.' });
  }

  const { chocadeiraId, temperatura, umidade, conectado, fastForward, definirDiaCiclo } = req.body || {};

  const firebaseDbUrl = 'https://projeto-senai-3d6bb-default-rtdb.firebaseio.com';
  const id = String(chocadeiraId || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) {
    return res.status(400).json({ error: 'Informe um ID de chocadeira válido.' });
  }
  const chocadeiraUrl = `${firebaseDbUrl}/CHOCADEIRAS/${encodeURIComponent(id)}`;

  try {
    // Atualiza os sensores via REST API do Firebase (quando enviados)
    if (temperatura !== undefined || umidade !== undefined) {
      if (temperatura === undefined || umidade === undefined) {
        return res.status(400).json({ error: 'Temperatura e umidade são obrigatórias quando enviadas.' });
      }
      await fetch(`${chocadeiraUrl}/sensores.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          temperatura: Number(temperatura),
          umidade: Number(umidade),
        }),
      });
    }

    // Atualiza o status
    if (conectado !== undefined) {
      await fetch(`${chocadeiraUrl}/status.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conectado: Boolean(conectado) }),
      });
    }

    // Fast-forward de ciclo para testes: avança dias/horas ajustando data_inicio.
    if (fastForward || definirDiaCiclo !== undefined) {
      const cicloResp = await fetch(`${chocadeiraUrl}/ciclos/ativo.json`);
      const ciclo = await cicloResp.json();
      if (!ciclo || !ciclo.data_inicio) {
        return res.status(400).json({ error: 'Nenhum ciclo ativo para simular fast-forward.' });
      }

      let novaDataInicio = new Date(ciclo.data_inicio);

      if (definirDiaCiclo !== undefined) {
        const diaAlvo = Number(definirDiaCiclo);
        if (!Number.isFinite(diaAlvo) || diaAlvo < 1) {
          return res.status(400).json({ error: 'definirDiaCiclo deve ser um número >= 1.' });
        }
        // Define o início para que "agora" caia no dia alvo (Dia 1 = data_inicio).
        const agora = Date.now();
        novaDataInicio = new Date(agora - (diaAlvo - 1) * 24 * 60 * 60 * 1000 - 60 * 1000);
      } else {
        const dias = Number(fastForward?.dias || 0);
        const horas = Number(fastForward?.horas || 0);
        if (!Number.isFinite(dias) || !Number.isFinite(horas)) {
          return res.status(400).json({ error: 'fastForward.dias/horas inválidos.' });
        }
        // Avançar no tempo = mover data_inicio para trás.
        novaDataInicio = new Date(novaDataInicio.getTime() - (dias * 24 + horas) * 60 * 60 * 1000);
      }

      await fetch(`${chocadeiraUrl}/ciclos/ativo.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data_inicio: novaDataInicio.toISOString() }),
      });

      return res.status(200).json({
        success: true,
        message: 'Fast-forward aplicado com sucesso.',
        data_inicio: novaDataInicio.toISOString(),
      });
    }

    return res.status(200).json({ success: true, message: 'Hardware simulado com sucesso!' });
  } catch (error) {
    console.error('Erro na API:', error);
    return res.status(500).json({ error: 'Erro interno ao atualizar o Firebase.' });
  }
}
