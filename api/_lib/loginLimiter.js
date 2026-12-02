import { createHash } from 'node:crypto';

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// Limites por janela de 15 minutos.
// - ipId: tentativas de um mesmo IP contra um mesmo equipamento. É o limite
//   principal contra força bruta e só bloqueia quem está errando.
// - ip: tentativas de um IP contra qualquer ID (varredura de IDs).
// - id: teto global por equipamento contra força bruta distribuída. É alto o
//   bastante para que um atacante isolado não consiga travar o dono legítimo.
export const LOGIN_LIMITS = Object.freeze({
  ipId: 5,
  ip: 20,
  id: 50,
});

export function chaveRateLimit(tipo, valor) {
  return createHash('sha256').update(`${tipo}:${valor}`).digest('hex');
}

export function criarLimitadorLogin(database, { limits = LOGIN_LIMITS, now = Date.now } = {}) {
  async function consumir(chave, maxAttempts) {
    const ref = database.ref(`AUTH_LOGIN_LIMITS/${chave}`);
    const agora = now();
    const resultado = await ref.transaction((atual) => {
      if (atual?.blockedUntil > agora) return;
      if (!atual || agora - atual.windowStartedAt >= LOGIN_WINDOW_MS) {
        return { windowStartedAt: agora, attempts: 1 };
      }
      if (atual.attempts >= maxAttempts) {
        return { ...atual, blockedUntil: agora + LOGIN_WINDOW_MS };
      }
      return { ...atual, attempts: atual.attempts + 1 };
    }, undefined, false);

    const valor = resultado.snapshot?.val();
    return resultado.committed && (!valor?.blockedUntil || valor.blockedUntil <= agora);
  }

  return {
    async consume(id, ip, equipamentoExiste) {
      const origem = ip || 'unknown';
      if (!await consumir(chaveRateLimit('ip', origem), limits.ip)) return false;
      if (!equipamentoExiste) return true;
      if (!await consumir(chaveRateLimit('ip-id', `${origem}|${id}`), limits.ipId)) return false;
      return consumir(chaveRateLimit('id', id), limits.id);
    },
    async limpar(id, ip, equipamentoExiste) {
      // Só o contador IP+ID é zerado no sucesso. Os contadores por IP e por ID
      // continuam valendo para que um login válido não "reinicie" uma varredura
      // ou um ataque distribuído em andamento.
      if (!equipamentoExiste) return;
      await database.ref(`AUTH_LOGIN_LIMITS/${chaveRateLimit('ip-id', `${ip || 'unknown'}|${id}`)}`).remove();
    },
  };
}
