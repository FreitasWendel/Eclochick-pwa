// src/services/CicloService.js
import { ref, set, update, get, remove, onValue } from '@firebase/database';
import { db } from './firebase';
import { FasesCiclo, CicloAtivo } from '../models/CicloModel';
import { NotificationService } from './NotificationService';
import { caminhoChocadeira } from './ChocadeiraService';
import { getEspecieConfig, calcularDiaAtual, getSetpointsDaFase, getFasePorDia } from '../utils/config';
import { obterFaixaOperacionalGlobal, validarLeituraSensor } from '../utils/validacaoLeitura.js';

// Normaliza ciclos antigos para o novo formato, mantendo compatibilidade.
function normalizarCiclo(ciclo) {
  if (!ciclo) return null;
  const especie = ciclo.especie || 'galinha';
  const especieConfig = getEspecieConfig(especie);
  const faseAtual = ciclo.faseAtual || ciclo.fase || FasesCiclo.INCUBACAO;
  const setpointsPadrao = getSetpointsDaFase(especieConfig, faseAtual);

  return {
    ...ciclo,
    especie,
    fase: faseAtual,
    faseAtual,
    modoAutomatico: ciclo.modoAutomatico !== false,
    viragemAtiva: typeof ciclo.viragemAtiva === 'boolean' ? ciclo.viragemAtiva : setpointsPadrao.viragemAtiva,
    pesoInicialBandeja: ciclo.pesoInicialBandeja ?? null,
    pesoTransferenciaBandeja: ciclo.pesoTransferenciaBandeja ?? null,
    setpointsAtuais: ciclo.setpointsAtuais || {
      temperaturaAlvo: setpointsPadrao.temperaturaAlvo,
      umidadeAlvo: setpointsPadrao.umidadeAlvo,
      viragemAtiva: setpointsPadrao.viragemAtiva,
    },
    notificacoes: ciclo.notificacoes || {},
  };
}

function buildConfigHardware(especieConfig, fase) {
  const faseConfig = fase === FasesCiclo.ECLOSAO ? especieConfig.eclosao : especieConfig.incubacao;
  return {
    // Campos legados / hardware
    temp_min: faseConfig.tempMin,
    temp_max: faseConfig.tempMax,
    umid_min: faseConfig.umidMin,
    umid_max: faseConfig.umidMax,
    viragem_automatica: faseConfig.viragemAtiva,
    // Campos de automação
    temp_alvo: faseConfig.tempIdeal,
    umid_alvo: faseConfig.umidIdeal,
    viragemAtiva: faseConfig.viragemAtiva,
    fase_atual: fase,
    especie: undefined, // não sobrescrever indevidamente; removido abaixo
  };
}

function limparUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

export const CicloService = {
  // 1. INICIAR CICLO
  iniciarCiclo: async (quantidadeOvosOuOpcoes, especieArg = 'galinha', pesoInicialBandejaArg = null, chocadeiraIdArg) => {
    const opcoes = typeof quantidadeOvosOuOpcoes === 'object' && quantidadeOvosOuOpcoes !== null
      ? quantidadeOvosOuOpcoes
      : {
        quantidadeOvos: quantidadeOvosOuOpcoes,
        especie: especieArg,
        pesoInicialBandeja: pesoInicialBandejaArg,
        chocadeiraId: chocadeiraIdArg,
      };
    const chocadeiraId = opcoes.chocadeiraId || chocadeiraIdArg;

    const novoCiclo = new CicloAtivo({
      quantidadeOvos: opcoes.quantidadeOvos,
      especie: opcoes.especie || 'galinha',
      dataInicio: opcoes.dataInicio ? new Date(opcoes.dataInicio) : new Date(),
      pesoInicialBandeja: opcoes.pesoInicialBandeja ?? null,
      modoAutomatico: opcoes.modoAutomatico !== false,
    });

    const especieConfig = getEspecieConfig(novoCiclo.especie);
    const configHardware = limparUndefined(buildConfigHardware(especieConfig, FasesCiclo.INCUBACAO));
    const payloadCiclo = JSON.parse(JSON.stringify(novoCiclo));

    await set(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')), payloadCiclo);
    await update(ref(db, caminhoChocadeira(chocadeiraId, 'config')), configHardware);

    return novoCiclo;
  },

  // 2. VERIFICAR O ESTADO ATUAL (Deve rodar ao abrir o app ou em um timer)
  verificarEstadoDoCiclo: async (chocadeiraId) => {
    const snapshot = await get(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')));
    if (!snapshot.exists()) return null;

    const ciclo = normalizarCiclo(snapshot.val());
    const sensoresSnap = await get(ref(db, caminhoChocadeira(chocadeiraId, 'sensores')));
    const sensores = sensoresSnap.exists() ? sensoresSnap.val() : null;

    const cicloAtualizado = await CicloService.avaliarEAtualizarEstadoCiclo(ciclo, {
      sensores,
      persistir: true,
      chocadeiraId,
    });
    return cicloAtualizado;
  },

  // Observa o ciclo ativo em tempo real (retorna unsubscribe).
  ouvirCicloAtivo: (callback, chocadeiraId, onError) => {
    return onValue(
      ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')),
      (snapshot) => callback(snapshot.val()),
      onError
    );
  },

  // Observa o histórico em tempo real (retorna unsubscribe).
  ouvirHistorico: (callback, chocadeiraId) => {
    return onValue(ref(db, caminhoChocadeira(chocadeiraId, 'historico')), (snapshot) => {
      const data = snapshot.val();
      if (!data) {
        callback([]);
        return;
      }
      const lista = Object.keys(data)
        .map((id) => ({ id, ...data[id] }))
        .sort((a, b) => {
          const da = new Date(a.dataFim || a.data_fim || a.data_inicio || 0).getTime();
          const dbb = new Date(b.dataFim || b.data_fim || b.data_inicio || 0).getTime();
          return dbb - da;
        });
      callback(lista);
    });
  },

  // Sincronização automática do ciclo (fase, viragem, setpoints, notificações).
  avaliarEAtualizarEstadoCiclo: async (cicloEntrada, {
    agora = new Date(),
    sensores = null,
    persistir = true,
    chocadeiraId,
  } = {}) => {
    const ciclo = normalizarCiclo(cicloEntrada);
    if (!ciclo) return null;

    const especieConfig = getEspecieConfig(ciclo.especie);
    const diaAtual = calcularDiaAtual(ciclo.data_inicio, agora);
    const faseEsperada = getFasePorDia(diaAtual, especieConfig);
    const atualizacoesCiclo = {};
    const atualizacoesConfig = {};
    let houveMudanca = false;

    // Alertas de sensores usando setpoints atuais/fase.
    if (sensores) {
      const errosLeitura = validarLeituraSensor(sensores, obterFaixaOperacionalGlobal());
      if (errosLeitura.length) {
        console.warn('Leitura inválida ignorada ao processar o ciclo:', errosLeitura.join(' '));
      } else {
        const faseRef = ciclo.faseAtual || FasesCiclo.INCUBACAO;
        const faseCfg = faseRef === FasesCiclo.ECLOSAO ? especieConfig.eclosao : especieConfig.incubacao;
        const temp = sensores.temperatura;
        const umid = sensores.umidade;
        if (temp < faseCfg.tempMin || temp > faseCfg.tempMax) {
          NotificationService.enviar(
            "Alerta de Temperatura!",
            `Temp atual: ${temp.toFixed(1)}°C. Fora do ideal (${faseCfg.tempMin.toFixed(1)} - ${faseCfg.tempMax.toFixed(1)}°C).`,
            { tag: 'alerta-temp' }
          );
        }
        if (umid < faseCfg.umidMin || umid > faseCfg.umidMax) {
          NotificationService.enviar(
            "Alerta de Umidade!",
            `Umidade atual: ${umid.toFixed(0)}%. Fora do ideal (${faseCfg.umidMin} - ${faseCfg.umidMax}%).`,
            { tag: 'alerta-umid' }
          );
        }
      }
    }

    // Transição automática para eclosão ao atingir o dia de transferência.
    if (ciclo.modoAutomatico !== false && diaAtual >= especieConfig.diaTransferencia && ciclo.faseAtual !== FasesCiclo.ECLOSAO) {
      const setpointsEclosao = getSetpointsDaFase(especieConfig, FasesCiclo.ECLOSAO);
      atualizacoesCiclo.faseAtual = FasesCiclo.ECLOSAO;
      atualizacoesCiclo.fase = FasesCiclo.ECLOSAO;
      atualizacoesCiclo.viragemAtiva = false;
      atualizacoesCiclo.setpointsAtuais = {
        temperaturaAlvo: setpointsEclosao.temperaturaAlvo,
        umidadeAlvo: setpointsEclosao.umidadeAlvo,
        viragemAtiva: false,
      };

      Object.assign(atualizacoesConfig, limparUndefined(buildConfigHardware(especieConfig, FasesCiclo.ECLOSAO)));
      houveMudanca = true;

      NotificationService.enviar(
        "Fase de Eclosão iniciada",
        `Fase de Eclosão iniciada (Dia ${diaAtual})! Viragem de ovos desligada automaticamente. Temperatura ajustada para ${setpointsEclosao.temperaturaAlvo.toFixed(1)}°C e umidade para ${setpointsEclosao.umidadeAlvo}%.`,
        { tag: 'fase-eclosao' }
      );
    }

    // Garante que, em eclosão, a viragem permaneça desligada no modo automático.
    const faseEfetiva = atualizacoesCiclo.faseAtual || ciclo.faseAtual;
    if (ciclo.modoAutomatico !== false && faseEfetiva === FasesCiclo.ECLOSAO && ciclo.viragemAtiva !== false) {
      atualizacoesCiclo.viragemAtiva = false;
      atualizacoesCiclo.setpointsAtuais = {
        ...(atualizacoesCiclo.setpointsAtuais || ciclo.setpointsAtuais),
        viragemAtiva: false,
      };
      atualizacoesConfig.viragem_automatica = false;
      atualizacoesConfig.viragemAtiva = false;
      houveMudanca = true;
    }

    // Lembretes de ovoscopia (sem duplicidade).
    for (const diaOvoscopia of especieConfig.diasOvoscopia || []) {
      const flag = `ovoscopiaDia${diaOvoscopia}`;
      if (diaAtual === diaOvoscopia && !ciclo.notificacoes?.[flag]) {
        NotificationService.enviar(
          "Lembrete de ovoscopia",
          `Dia ${diaOvoscopia}: realize a ovoscopia dos ovos (${especieConfig.nome}).`,
          { tag: `ovoscopia-${diaOvoscopia}` }
        );
        atualizacoesCiclo[`notificacoes/${flag}`] = true;
        houveMudanca = true;
      }
    }

    // Alerta diário de resfriamento/borrifação para patos/marrecos.
    if (especieConfig.requerResfriamentoDiario && diaAtual >= 8 && diaAtual < especieConfig.diaTransferencia) {
      const flag = `resfriamentoDia${diaAtual}`;
      if (!ciclo.notificacoes?.[flag]) {
        NotificationService.enviar(
          "Resfriamento e borrifação",
          `Dia ${diaAtual} (${especieConfig.nome}): realize resfriamento por 15-20 min e borrifação com água morna.`,
          { tag: `resfriamento-${diaAtual}` }
        );
        atualizacoesCiclo[`notificacoes/${flag}`] = true;
        houveMudanca = true;
      }
    }

    // Alerta de último dia.
    if (diaAtual === especieConfig.diasTotais && !ciclo.notificacoes?.ultimoDia) {
      NotificationService.enviar("Último dia!", `Hoje é o ${especieConfig.diasTotais}º dia. Verifique a eclosão e finalize o ciclo no app.`, { tag: 'ultimo-dia' });
      atualizacoesCiclo['notificacoes/ultimoDia'] = true;
      houveMudanca = true;
    }

    if (persistir && houveMudanca) {
      if (Object.keys(atualizacoesCiclo).length > 0) {
        await update(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')), atualizacoesCiclo);
      }
      if (Object.keys(atualizacoesConfig).length > 0) {
        await update(ref(db, caminhoChocadeira(chocadeiraId, 'config')), atualizacoesConfig);
      }
    }

    const cicloFinal = normalizarCiclo({
      ...ciclo,
      ...atualizacoesCiclo,
      faseAtual: atualizacoesCiclo.faseAtual || ciclo.faseAtual,
      fase: atualizacoesCiclo.fase || ciclo.fase,
      viragemAtiva: typeof atualizacoesCiclo.viragemAtiva === 'boolean' ? atualizacoesCiclo.viragemAtiva : ciclo.viragemAtiva,
      setpointsAtuais: atualizacoesCiclo.setpointsAtuais || ciclo.setpointsAtuais,
      notificacoes: {
        ...(ciclo.notificacoes || {}),
        ...Object.fromEntries(Object.entries(atualizacoesCiclo).filter(([k]) => k.startsWith('notificacoes/')).map(([k, v]) => [k.replace('notificacoes/', ''), v])),
      },
    });

    return {
      ...cicloFinal,
      diasDecorridos: diaAtual,
      diasTotais: especieConfig.diasTotais,
      diaTransferencia: especieConfig.diaTransferencia,
      faseEsperada,
      especieConfig,
    };
  },

  // 3. MUDANÇA AUTOMÁTICA PARA FASE DE ECLOSÃO (compatibilidade)
  mudarParaFaseEclosao: async (ciclo, chocadeiraId) => {
    const normalizado = normalizarCiclo(ciclo);
    const especieConfig = getEspecieConfig(normalizado.especie);
    const setpoints = getSetpointsDaFase(especieConfig, FasesCiclo.ECLOSAO);
    await update(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')), {
      fase: FasesCiclo.ECLOSAO,
      faseAtual: FasesCiclo.ECLOSAO,
      viragemAtiva: false,
      setpointsAtuais: { temperaturaAlvo: setpoints.temperaturaAlvo, umidadeAlvo: setpoints.umidadeAlvo, viragemAtiva: false },
    });
    await update(ref(db, caminhoChocadeira(chocadeiraId, 'config')), limparUndefined(buildConfigHardware(especieConfig, FasesCiclo.ECLOSAO)));
    NotificationService.enviar(
      "Fase de Eclosão iniciada",
      `Viragem de ovos desligada automaticamente. Temperatura ajustada para ${setpoints.temperaturaAlvo.toFixed(1)}°C e umidade para ${setpoints.umidadeAlvo}%.`,
      { tag: 'fase-eclosao' }
    );
  },

  // Registra peso na transferência e calcula perda.
  registrarPesoTransferencia: async (pesoTransferenciaBandeja, chocadeiraId) => {
    const snapshot = await get(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')));
    if (!snapshot.exists()) throw new Error("Nenhum ciclo ativo.");
    const ciclo = normalizarCiclo(snapshot.val());
    const peso = Number(pesoTransferenciaBandeja);
    if (!Number.isFinite(peso) || peso <= 0) throw new Error("Peso de transferência inválido.");

    await update(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')), { pesoTransferenciaBandeja: peso });
    return { ...ciclo, pesoTransferenciaBandeja: peso };
  },

  // 4. FINALIZAR CICLO E CALCULAR EFICIÊNCIA
  finalizarCiclo: async (ovosEclodidos, { status = 'Concluído', chocadeiraId } = {}) => {
    const snapshot = await get(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')));
    if (!snapshot.exists()) throw new Error("Nenhum ciclo ativo.");

    const ciclo = normalizarCiclo(snapshot.val());
    const dataFim = new Date().toISOString();
    const especieConfig = getEspecieConfig(ciclo.especie);
    const diasConcluidos = calcularDiaAtual(ciclo.data_inicio, dataFim);
    const ovosIniciais = Number(ciclo.quantidade_ovos) || 0;
    const eclodidos = Number(ovosEclodidos) || 0;
    const taxaSucesso = ovosIniciais > 0 ? ((eclodidos / ovosIniciais) * 100).toFixed(1) : '0.0';

    const formatarData = (isoString) => {
      const d = new Date(isoString);
      const dia = String(d.getDate()).padStart(2, '0');
      const mes = String(d.getMonth() + 1).padStart(2, '0');
      const ano = d.getFullYear();
      return `${dia}/${mes}/${ano}`;
    };

    const registroHistorico = {
      // Campos solicitados
      especie: especieConfig.nome || ciclo.especie,
      especieId: ciclo.especie,
      dataInicio: ciclo.data_inicio,
      dataFim,
      data_inicio: formatarData(ciclo.data_inicio),
      data_fim: formatarData(dataFim),
      diasTotais: especieConfig.diasTotais,
      diasConcluidos,
      ovosIniciais,
      ovosEclodidos: eclodidos,
      taxaEclosao: `${taxaSucesso}%`,
      status,
      mediaTemperatura: ciclo.mediaTemperatura ?? null,
      mediaUmidade: ciclo.mediaUmidade ?? null,
      // Compatibilidade com registros antigos
      quantidade_ovos: ovosIniciais,
      ovos_eclodidos: eclodidos,
      taxa_sucesso: `${taxaSucesso}%`,
      especieNome: especieConfig.nome,
      faseFinal: ciclo.faseAtual,
      pesoInicialBandeja: ciclo.pesoInicialBandeja ?? null,
      pesoTransferenciaBandeja: ciclo.pesoTransferenciaBandeja ?? null,
    };

    await set(ref(db, caminhoChocadeira(chocadeiraId, `historico/${ciclo.id}`)), registroHistorico);
    await remove(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')));

    // Reseta o hardware para padrão seguro (galinha/incubação) mantendo compatibilidade.
    const configPadrao = getEspecieConfig('galinha').incubacao;
    await update(ref(db, caminhoChocadeira(chocadeiraId, 'config')), {
      temp_min: configPadrao.tempMin,
      temp_max: configPadrao.tempMax,
      umid_min: configPadrao.umidMin,
      umid_max: configPadrao.umidMax,
      temp_alvo: configPadrao.tempIdeal,
      umid_alvo: configPadrao.umidIdeal,
      viragem_automatica: true,
      viragemAtiva: true,
      fase_atual: FasesCiclo.INCUBACAO,
    });

    return registroHistorico;
  }
};
