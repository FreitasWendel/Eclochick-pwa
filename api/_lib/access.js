export function tokenAutorizaChocadeira(decodedToken, id, credential) {
  return Boolean(
    decodedToken
    && decodedToken.uid === id
    && decodedToken.chocadeiraId === id
    && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(String(id || ''))
    && credential?.active === true
    && (
      Number.isSafeInteger(credential.credentialVersion)
        ? decodedToken.credentialVersion === credential.credentialVersion
        : credential.credentialVersion === undefined && decodedToken.credentialVersion === 0
    )
  );
}

export function validarUrlBancoSimulador(productionUrl, simulatorUrl) {
  if (!productionUrl || !simulatorUrl) return null;

  try {
    if (new URL(productionUrl).host === new URL(simulatorUrl).host) return null;
  } catch {
    return null;
  }
  return simulatorUrl;
}
