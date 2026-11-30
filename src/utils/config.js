// src/utils/config.js
// Parâmetros técnicos oficiais da Embrapa para incubação artificial.
// Cada espécie define duas fases: incubacao (Fase 1) e eclosao/nascedouro (Fase 2).
export const ESPECIES_CONFIG = {
  galinha: {
    nome: "Galinha (Poedeira / Corte / Caipira)",
    diasTotais: 21,
    diaTransferencia: 18, // Dia em que a viragem DEVE ser desligada
    diasOvoscopia: [7, 18],
    incubacao: {
      tempMin: 37.5,
      tempIdeal: 37.7,
      tempMax: 37.8,
      umidMin: 55,
      umidIdeal: 58,
      umidMax: 60,
      viragemAtiva: true,
      intervaloViragemMinutos: 60,
    },
    eclosao: {
      tempMin: 36.8,
      tempIdeal: 37.0,
      tempMax: 37.2,
      umidMin: 65,
      umidIdeal: 70,
      umidMax: 75,
      viragemAtiva: false,
      intervaloViragemMinutos: 0,
    },
    perdaPesoMeta: { min: 11, max: 13 },
  },

  codorna: {
    nome: "Codorna Japonesa",
    diasTotais: 17,
    diaTransferencia: 14,
    diasOvoscopia: [6, 14],
    incubacao: {
      tempMin: 37.5,
      tempIdeal: 37.7,
      tempMax: 37.8,
      umidMin: 55,
      umidIdeal: 58,
      umidMax: 60,
      viragemAtiva: true,
      intervaloViragemMinutos: 60,
    },
    eclosao: {
      tempMin: 37.0,
      tempIdeal: 37.1,
      tempMax: 37.2,
      umidMin: 65,
      umidIdeal: 68,
      umidMax: 70,
      viragemAtiva: false,
      intervaloViragemMinutos: 0,
    },
    perdaPesoMeta: { min: 11, max: 13 },
  },

  peru: {
    nome: "Peru",
    diasTotais: 28,
    diaTransferencia: 25,
    diasOvoscopia: [10, 25],
    incubacao: {
      tempMin: 37.4,
      tempIdeal: 37.5,
      tempMax: 37.6,
      umidMin: 55,
      umidIdeal: 58,
      umidMax: 60,
      viragemAtiva: true,
      intervaloViragemMinutos: 60,
    },
    eclosao: {
      tempMin: 36.5,
      tempIdeal: 36.8,
      tempMax: 37.0,
      umidMin: 70,
      umidIdeal: 73,
      umidMax: 75,
      viragemAtiva: false,
      intervaloViragemMinutos: 0,
    },
    perdaPesoMeta: { min: 11, max: 13 },
  },

  pato: {
    nome: "Pato / Marreco",
    diasTotais: 28,
    diaTransferencia: 25,
    diasOvoscopia: [10, 25],
    requerResfriamentoDiario: true, // A partir do dia 8: 15-20 min + borrifação de água morna
    incubacao: {
      tempMin: 37.4,
      tempIdeal: 37.5,
      tempMax: 37.6,
      umidMin: 60,
      umidIdeal: 63,
      umidMax: 65,
      viragemAtiva: true,
      intervaloViragemMinutos: 60,
    },
    eclosao: {
      tempMin: 36.5,
      tempIdeal: 36.8,
      tempMax: 37.0,
      umidMin: 75,
      umidIdeal: 78,
      umidMax: 80,
      viragemAtiva: false,
      intervaloViragemMinutos: 0,
    },
    perdaPesoMeta: { min: 11, max: 13 },
  },

  angola: {
    nome: "Galinha-d'angola",
    diasTotais: 28,
    diaTransferencia: 24,
    diasOvoscopia: [10, 24],
    incubacao: {
      tempMin: 37.5,
      tempIdeal: 37.7,
      tempMax: 37.8,
      umidMin: 55,
      umidIdeal: 58,
      umidMax: 60,
      viragemAtiva: true,
      intervaloViragemMinutos: 60,
    },
    eclosao: {
      tempMin: 36.8,
      tempIdeal: 37.0,
      tempMax: 37.2,
      umidMin: 70,
      umidIdeal: 73,
      umidMax: 75,
      viragemAtiva: false,
      intervaloViragemMinutos: 0,
    },
    perdaPesoMeta: { min: 11, max: 13 },
  },
};

// Retorna a configuração da espécie ou, por segurança, a da galinha.
export function getEspecieConfig(especie) {
  return ESPECIES_CONFIG[especie] || ESPECIES_CONFIG.galinha;
}

// Calcula o dia atual do ciclo (Dia 1 = dia de início).
export function calcularDiaAtual(dataInicio, agora = new Date()) {
  const inicio = new Date(dataInicio);
  const diffMs = Math.max(0, agora.getTime() - inicio.getTime());
  return Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
}

// Determina a fase esperada para o dia atual.
export function getFasePorDia(diaAtual, especieConfig) {
  return diaAtual >= especieConfig.diaTransferencia ? 'eclosao' : 'incubacao';
}

// Retorna os setpoints ativos para a fase informada.
export function getSetpointsDaFase(especieConfig, fase) {
  const faseConfig = fase === 'eclosao' ? especieConfig.eclosao : especieConfig.incubacao;
  return {
    temperaturaAlvo: faseConfig.tempIdeal,
    umidadeAlvo: faseConfig.umidIdeal,
    viragemAtiva: faseConfig.viragemAtiva,
    intervaloViragemMinutos: faseConfig.intervaloViragemMinutos ?? 0,
  };
}

// Calcula percentual de perda de peso da bandeja/ovos.
export function calcularPerdaPeso(pesoInicial, pesoAtual) {
  const inicial = Number(pesoInicial);
  const atual = Number(pesoAtual);
  if (!Number.isFinite(inicial) || inicial <= 0 || !Number.isFinite(atual) || atual < 0) return null;
  return ((inicial - atual) / inicial) * 100;
}

// Classifica a perda de peso em relação à meta da espécie.
export function classificarPerdaPeso(perdaPercentual, meta = { min: 11, max: 13 }) {
  if (perdaPercentual == null || !Number.isFinite(perdaPercentual)) return 'indisponivel';
  if (perdaPercentual < meta.min) return 'abaixo'; // umidade muito alta
  if (perdaPercentual > meta.max) return 'acima';  // umidade muito baixa
  return 'ideal';
}
