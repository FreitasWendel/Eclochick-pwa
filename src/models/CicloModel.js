// src/models/CicloModel.js
import { ESPECIES_CONFIG, getEspecieConfig, getSetpointsDaFase } from '../utils/config';

export const FasesCiclo = {
  INCUBACAO: 'incubacao', // Fase 1
  ECLOSAO: 'eclosao',     // Fase 2 / Nascedouro
  FINALIZADO: 'finalizado'
};

// Cria um ciclo ativo compatível com o fluxo atual e com a automação por espécie.
export class CicloAtivo {
  constructor({
    quantidadeOvos,
    especie = 'galinha',
    dataInicio = new Date(),
    pesoInicialBandeja = null,
  }) {
    const configEspecie = getEspecieConfig(especie);
    const setpointsIniciais = getSetpointsDaFase(configEspecie, FasesCiclo.INCUBACAO);

    this.id = crypto.randomUUID();
    this.quantidade_ovos = Number(quantidadeOvos);
    this.data_inicio = dataInicio instanceof Date ? dataInicio.toISOString() : new Date(dataInicio).toISOString();

    // Novos campos de automação
    this.especie = ESPECIES_CONFIG[especie] ? especie : 'galinha';
    this.faseAtual = FasesCiclo.INCUBACAO;
    this.fase = FasesCiclo.INCUBACAO; // Compatibilidade com versões anteriores
    this.viragemAtiva = setpointsIniciais.viragemAtiva;
    this.modoAutomatico = true; // Sempre automático e imutável durante o ciclo
    this.pesoInicialBandeja = pesoInicialBandeja == null || pesoInicialBandeja === '' ? null : Number(pesoInicialBandeja);
    this.pesoTransferenciaBandeja = null;
    this.setpointsAtuais = {
      temperaturaAlvo: setpointsIniciais.temperaturaAlvo,
      umidadeAlvo: setpointsIniciais.umidadeAlvo,
      viragemAtiva: setpointsIniciais.viragemAtiva,
    };

    // Flags de notificação para evitar duplicidade
    this.notificacoes = {};
    this.ovos_eclodidos = null;
  }
}
