import { PIN_PATTERN, verificarHashPin } from './pin.js';

export class LoginError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function autenticarPorPin(dependencies, { id, pin, ip }) {
  const chocadeiraId = String(id ?? '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(chocadeiraId)) {
    throw new LoginError('Informe um ID de chocadeira válido.', 400);
  }
  if (!PIN_PATTERN.test(String(pin ?? ''))) {
    throw new LoginError('Informe um PIN numérico de 8 a 12 dígitos.', 400);
  }

  const [equipamento, credencial] = await Promise.all([
    dependencies.obterEquipamento(chocadeiraId),
    dependencies.obterCredencial(chocadeiraId),
  ]);
  const equipamentoExiste = equipamento !== null && equipamento !== undefined;
  const equipamentoAtivo = equipamentoExiste
    && equipamento.ativa !== false
    && equipamento.active !== false;
  if (!await dependencies.limiter.consume(chocadeiraId, ip, equipamentoExiste)) {
    throw new LoginError('Muitas tentativas. Aguarde antes de tentar novamente.', 429);
  }

  const pinCorreto = await verificarHashPin(pin, credencial);
  if (
    !equipamentoAtivo
    || credencial?.active !== true
    || !pinCorreto
  ) {
    throw new LoginError('ID ou PIN inválido, ou chocadeira indisponível.', 401);
  }

  await dependencies.limiter.limpar(chocadeiraId, ip, equipamentoExiste);
  const credentialVersion = Number.isSafeInteger(credencial.credentialVersion)
    && credencial.credentialVersion >= 0
    ? credencial.credentialVersion
    : 0;
  return dependencies.emitirToken(chocadeiraId, credentialVersion);
}
