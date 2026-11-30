// src/utils/validacaoConfig.js
// Regras de validação dos parâmetros (GP-05 a GP-12).
//
// ATENÇÃO: os limites abaixo são os limites operacionais do formulário.
// As faixas seguras da Embrapa são validadas separadamente como alertas visuais
// de risco embrionário, sem bloquear ajustes avançados dentro dos limites técnicos.
export const LIMITES = {
  temp_alvo: { nome: 'Temperatura alvo', unidade: '°C', min: 35.0, max: 40.0, casas: 1 },
  alerta_temperatura: { nome: 'Alerta de temperatura', unidade: '°C', min: 35.0, max: 43.0, casas: 1 },
  umid_alvo: { nome: 'Umidade alvo', unidade: '%', min: 30, max: 90, casas: 0 },
};

export const CAMPOS_NUMERICOS = Object.keys(LIMITES);

// Faixas seguras de referência Embrapa para alerta visual (não bloqueante).
export const FAIXAS_SEGURAS_EMBRAPA = {
  temperatura: { min: 36.5, max: 38.0, unidade: '°C' },
  umidade: { min: 45, max: 85, unidade: '%' },
};

// Limites técnicos absolutos para customização por espécie.
export const LIMITES_ESPECIE = {
  diasTotais: { min: 1, max: 60, casas: 0, nome: 'Dias totais' },
  diaTransferencia: { min: 1, max: 60, casas: 0, nome: 'Dia de transferência' },
  tempMin: { min: 35.0, max: 40.0, casas: 1, nome: 'Temperatura mínima' },
  tempIdeal: { min: 35.0, max: 40.0, casas: 1, nome: 'Temperatura ideal' },
  tempMax: { min: 35.0, max: 40.0, casas: 1, nome: 'Temperatura máxima' },
  umidMin: { min: 30, max: 90, casas: 0, nome: 'Umidade mínima' },
  umidIdeal: { min: 30, max: 90, casas: 0, nome: 'Umidade ideal' },
  umidMax: { min: 30, max: 90, casas: 0, nome: 'Umidade máxima' },
  intervaloViragemMinutos: { min: 0, max: 720, casas: 0, nome: 'Intervalo de viragem (min)' },
};

// Aceita "37.5" ou "37,5". Retorna número ou NaN. Só dígitos, um separador, sinal opcional.
export function converterNumero(texto) {
  const t = String(texto ?? '').trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Number(t);
}

// Retorna avisos visuais de risco embrionário com base nas faixas seguras da Embrapa.
export function validarRiscoEmbrapa({ temp_alvo, alerta_temperatura, umid_alvo } = {}) {
  const avisos = {};
  const temp = converterNumero(temp_alvo);
  const alerta = converterNumero(alerta_temperatura);
  const umid = converterNumero(umid_alvo);
  const faixaTemp = FAIXAS_SEGURAS_EMBRAPA.temperatura;
  const faixaUmid = FAIXAS_SEGURAS_EMBRAPA.umidade;

  if (Number.isFinite(temp) && (temp < faixaTemp.min || temp > faixaTemp.max)) {
    avisos.temp_alvo = `Risco embrionário: temperatura fora da faixa segura Embrapa (${faixaTemp.min}°C a ${faixaTemp.max}°C).`;
  }
  if (Number.isFinite(alerta) && (alerta < faixaTemp.min || alerta > faixaTemp.max)) {
    avisos.alerta_temperatura = `Risco embrionário: alerta fora da faixa segura Embrapa (${faixaTemp.min}°C a ${faixaTemp.max}°C).`;
  }
  if (Number.isFinite(umid) && (umid < faixaUmid.min || umid > faixaUmid.max)) {
    avisos.umid_alvo = `Risco embrionário: umidade fora da faixa segura Embrapa (${faixaUmid.min}% a ${faixaUmid.max}%).`;
  }
  return avisos;
}

// Valida o formulário (valores em texto). Retorna { erros: {campo: msg}, valores, avisos }
export function validarConfig(form) {
  const erros = {};
  const valores = { viragem_automatica: Boolean(form.viragem_automatica) };

  for (const campo of CAMPOS_NUMERICOS) {
    const { nome, unidade, min, max, casas } = LIMITES[campo];
    const bruto = String(form[campo] ?? '').trim();

    if (bruto === '') {                                   // GP-05
      erros[campo] = `${nome} é obrigatória.`;
      continue;
    }
    const n = converterNumero(bruto);
    if (Number.isNaN(n)) {                                // GP-06
      erros[campo] = `${nome} aceita somente números.`;
      continue;
    }
    if (n < min || n > max) {                             // GP-07, GP-08 (limites inclusivos: GP-09, GP-10)
      erros[campo] = `${nome} deve estar entre ${min} e ${max} ${unidade}.`;
      continue;
    }
    valores[campo] = Number(n.toFixed(casas));
  }

  // GP-11 (adaptado ao modelo atual): alerta precisa ser maior que a temperatura alvo.
  if (!erros.temp_alvo && !erros.alerta_temperatura &&
      valores.alerta_temperatura <= valores.temp_alvo) {
    erros.alerta_temperatura = 'O alerta de temperatura deve ser maior que a temperatura alvo.';
  }

  const avisos = validarRiscoEmbrapa(form);
  return { erros, valores, avisos };
}

// Valida a configuração customizada de uma fase de espécie.
export function validarFaseEspecie(fase, nomeFase = 'Fase') {
  const erros = {};
  const valores = {};

  const validarNumero = (campo, minimo = LIMITES_ESPECIE[campo]?.min, maximo = LIMITES_ESPECIE[campo]?.max) => {
    const regra = LIMITES_ESPECIE[campo];
    const bruto = String(fase?.[campo] ?? '').trim();
    if (bruto === '') {
      erros[campo] = `${regra.nome} é obrigatório.`;
      return;
    }
    const n = converterNumero(bruto);
    if (!Number.isFinite(n)) {
      erros[campo] = `${regra.nome} aceita somente números.`;
      return;
    }
    if (n < minimo || n > maximo) {
      erros[campo] = `${regra.nome} deve estar entre ${minimo} e ${maximo}.`;
      return;
    }
    valores[campo] = Number(n.toFixed(regra.casas));
  };

  ['tempMin', 'tempIdeal', 'tempMax', 'umidMin', 'umidIdeal', 'umidMax', 'intervaloViragemMinutos']
    .forEach((campo) => validarNumero(campo));

  if (valores.tempMin != null && valores.tempIdeal != null && valores.tempMin > valores.tempIdeal) {
    erros.tempMin = `${nomeFase}: temperatura mínima não pode ser maior que a ideal.`;
  }
  if (valores.tempIdeal != null && valores.tempMax != null && valores.tempIdeal > valores.tempMax) {
    erros.tempMax = `${nomeFase}: temperatura máxima não pode ser menor que a ideal.`;
  }
  if (valores.umidMin != null && valores.umidIdeal != null && valores.umidMin > valores.umidIdeal) {
    erros.umidMin = `${nomeFase}: umidade mínima não pode ser maior que a ideal.`;
  }
  if (valores.umidIdeal != null && valores.umidMax != null && valores.umidIdeal > valores.umidMax) {
    erros.umidMax = `${nomeFase}: umidade máxima não pode ser menor que a ideal.`;
  }

  valores.viragemAtiva = Boolean(fase?.viragemAtiva);
  if (!valores.viragemAtiva) valores.intervaloViragemMinutos = 0;

  const avisos = {};
  if (valores.tempIdeal != null && (valores.tempIdeal < FAIXAS_SEGURAS_EMBRAPA.temperatura.min || valores.tempIdeal > FAIXAS_SEGURAS_EMBRAPA.temperatura.max)) {
    avisos.tempIdeal = `Risco embrionário: temperatura ideal fora da faixa segura Embrapa (${FAIXAS_SEGURAS_EMBRAPA.temperatura.min}°C a ${FAIXAS_SEGURAS_EMBRAPA.temperatura.max}°C).`;
  }
  if (valores.umidIdeal != null && (valores.umidIdeal < FAIXAS_SEGURAS_EMBRAPA.umidade.min || valores.umidIdeal > FAIXAS_SEGURAS_EMBRAPA.umidade.max)) {
    avisos.umidIdeal = `Risco embrionário: umidade ideal fora da faixa segura Embrapa (${FAIXAS_SEGURAS_EMBRAPA.umidade.min}% a ${FAIXAS_SEGURAS_EMBRAPA.umidade.max}%).`;
  }

  return { erros, valores, avisos };
}

// Valida configuração completa de uma espécie (incubação + eclosão).
export function validarConfigEspecie(config) {
  const erros = {};
  const valores = {};

  const diasTotais = converterNumero(config?.diasTotais);
  const diaTransferencia = converterNumero(config?.diaTransferencia);
  if (!Number.isFinite(diasTotais) || diasTotais < 1 || diasTotais > 60) {
    erros.diasTotais = 'Dias totais deve estar entre 1 e 60.';
  } else {
    valores.diasTotais = Math.round(diasTotais);
  }
  if (!Number.isFinite(diaTransferencia) || diaTransferencia < 1 || diaTransferencia > 60) {
    erros.diaTransferencia = 'Dia de transferência deve estar entre 1 e 60.';
  } else {
    valores.diaTransferencia = Math.round(diaTransferencia);
  }
  if (valores.diasTotais != null && valores.diaTransferencia != null && valores.diaTransferencia > valores.diasTotais) {
    erros.diaTransferencia = 'Dia de transferência não pode ser maior que os dias totais.';
  }

  const incubacao = validarFaseEspecie(config?.incubacao, 'Incubação');
  const eclosao = validarFaseEspecie(config?.eclosao, 'Eclosão');

  Object.entries(incubacao.erros).forEach(([k, v]) => { erros[`incubacao.${k}`] = v; });
  Object.entries(eclosao.erros).forEach(([k, v]) => { erros[`eclosao.${k}`] = v; });

  valores.incubacao = incubacao.valores;
  valores.eclosao = eclosao.valores;
  valores.nome = String(config?.nome || '').trim();
  valores.diasOvoscopia = Array.isArray(config?.diasOvoscopia) ? config.diasOvoscopia : [];

  return { erros, valores, avisos: { incubacao: incubacao.avisos, eclosao: eclosao.avisos } };
}
