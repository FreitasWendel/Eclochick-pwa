import {
  ESPECIES_CONFIG,
  calcularDiaAtual,
  getEspecieConfig,
  getFasePorDia,
} from './config.js';

export function obterFaixaOperacionalGlobal() {
  const fases = Object.values(ESPECIES_CONFIG).flatMap((especie) => [
    especie.incubacao,
    especie.eclosao,
  ]);
  return {
    tempMin: Math.min(...fases.map((fase) => fase.tempMin)),
    tempMax: Math.max(...fases.map((fase) => fase.tempMax)),
  };
}

export function obterLimitesOperacionaisLeitura(ciclo) {
  const especie = ciclo?.especie || 'galinha';
  const especieConfig = getEspecieConfig(especie);
  const diaAtual = ciclo?.data_inicio ? calcularDiaAtual(ciclo.data_inicio) : null;
  const fase = Number.isFinite(diaAtual)
    ? getFasePorDia(diaAtual, especieConfig)
    : (ciclo?.faseAtual || ciclo?.fase || 'incubacao');
  const faixa = fase === 'eclosao' ? especieConfig.eclosao : especieConfig.incubacao;

  return {
    fase,
    tempMin: faixa.tempMin,
    tempMax: faixa.tempMax,
  };
}

export function validarLeituraSensor(leitura, limites) {
  if (!leitura || typeof leitura !== 'object' || Array.isArray(leitura)) {
    return ['A leitura dos sensores deve ser um objeto válido.'];
  }

  const erros = [];
  const temperatura = leitura.temperatura;
  const umidade = leitura.umidade;

  if (typeof temperatura !== 'number' || !Number.isFinite(temperatura)) {
    erros.push('Temperatura deve ser um número finito.');
  } else if (
    !Number.isFinite(limites?.tempMin)
    || !Number.isFinite(limites?.tempMax)
  ) {
    erros.push('Limites operacionais de temperatura indisponíveis.');
  } else if (temperatura < limites.tempMin || temperatura > limites.tempMax) {
    erros.push(
      `Temperatura fora da faixa operacional da incubação (${limites.tempMin}°C a ${limites.tempMax}°C).`
    );
  }

  if (typeof umidade !== 'number' || !Number.isFinite(umidade)) {
    erros.push('Umidade deve ser um número finito.');
  } else if (umidade < 0 || umidade > 100) {
    erros.push('Umidade deve estar entre 0% e 100%.');
  }

  return erros;
}

function converterCampoNumerico(valor, nome) {
  if (typeof valor !== 'string' || !valor.trim()) {
    return { erro: `${nome} não pode ficar vazio.` };
  }

  const texto = valor.trim();
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(texto)) {
    return { erro: `${nome} deve conter somente um valor numérico.` };
  }

  const numero = Number(texto.replace(',', '.'));
  if (!Number.isFinite(numero)) {
    return { erro: `${nome} deve ser um número finito.` };
  }

  return { valor: numero };
}

export function converterLeituraSimulada(temperatura, umidade) {
  const temp = converterCampoNumerico(temperatura, 'Temperatura');
  const umid = converterCampoNumerico(umidade, 'Umidade');
  const erros = [temp.erro, umid.erro].filter(Boolean);

  return {
    leitura: erros.length ? null : { temperatura: temp.valor, umidade: umid.valor },
    erros,
  };
}
