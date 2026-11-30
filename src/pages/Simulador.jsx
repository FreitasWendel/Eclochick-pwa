// src/pages/Simulador.jsx
import { useState, useEffect } from 'react';
import { Thermometer, Droplets, Wifi, Send, FastForward, CalendarClock } from 'lucide-react';
import { get, ref, set, update } from 'firebase/database';
import { CicloService } from '../services/CicloService';
import { db } from '../services/firebase';
import {
  CHOCADEIRA_DEMONSTRACAO_ID,
  caminhoChocadeira,
  normalizarChocadeiraId,
  obterChocadeiraIdSalva,
  validarChocadeiraId,
} from '../services/ChocadeiraService';
import { getEspecieConfig, calcularDiaAtual, getSetpointsDaFase, getFasePorDia } from '../utils/config';
import toast from 'react-hot-toast';

function getInitialChocadeiraId() {
  const idNaUrl = new URLSearchParams(window.location.search).get('id');
  return normalizarChocadeiraId(idNaUrl) || obterChocadeiraIdSalva() || '';
}

export default function Simulador() {
  const [temp, setTemp] = useState('37.5');
  const [umid, setUmid] = useState('60');
  const [conectado, setConectado] = useState(true);
  const [chocadeiraId, setChocadeiraId] = useState(getInitialChocadeiraId);
  const [erroFirebase, setErroFirebase] = useState('');
  const [isEnviando, setIsEnviando] = useState(false);
  const [cicloObservado, setCicloObservado] = useState({ chocadeiraId: null, valor: null });
  const [diaAlvo, setDiaAlvo] = useState('17');
  const [diasAvancar, setDiasAvancar] = useState('1');
  const [horasAvancar, setHorasAvancar] = useState('0');
  const [isFastForward, setIsFastForward] = useState(false);
  const [isResetandoDemo, setIsResetandoDemo] = useState(false);

  useEffect(() => {
    if (!validarChocadeiraId(chocadeiraId)) return undefined;
    const unsub = CicloService.ouvirCicloAtivo(
      (val) => {
        setCicloObservado({ chocadeiraId, valor: val });
        setErroFirebase('');
      },
      chocadeiraId,
      (error) => {
        console.error('Erro ao observar ciclo da chocadeira:', error);
        setErroFirebase(`Falha ao conectar com ${chocadeiraId}: ${error?.message || 'acesso negado.'}`);
      }
    );
    return () => unsub();
  }, [chocadeiraId]);

  const cicloAtivo = cicloObservado.chocadeiraId === chocadeiraId ? cicloObservado.valor : null;
  const especieConfig = getEspecieConfig(cicloAtivo?.especie || 'galinha');
  const diaAtual = cicloAtivo?.data_inicio ? calcularDiaAtual(cicloAtivo.data_inicio, new Date()) : null;
  const faseAtual = diaAtual ? getFasePorDia(diaAtual, especieConfig) : (cicloAtivo?.faseAtual || 'incubacao');
  const setpoints = getSetpointsDaFase(especieConfig, faseAtual);
  const savedChocadeiraId = obterChocadeiraIdSalva();

  const atualizarChocadeiraId = (value) => {
    const id = normalizarChocadeiraId(value);
    setChocadeiraId(id);
    setErroFirebase('');

    const url = new URL(window.location.href);
    if (id) url.searchParams.set('id', id);
    else url.searchParams.delete('id');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  };

  const enviarDados = async () => {
    setIsEnviando(true);
    const loadingToast = toast.loading('Enviando dados para o app...');
    try {
      await update(ref(db, caminhoChocadeira(chocadeiraId, 'sensores')), {
        temperatura: Number(temp),
        umidade: Number(umid),
      });
      await update(ref(db, caminhoChocadeira(chocadeiraId, 'status')), { conectado: Boolean(conectado) });
      toast.success('Dados enviados! Olhe o app no celular.', { id: loadingToast });
    } catch (error) {
      console.error(`Erro ao enviar dados para ${chocadeiraId}:`, error);
      toast.error(
        `Erro ao enviar dados: ${error?.code || error?.message || 'falha desconhecida'}`,
        { id: loadingToast }
      );
    } finally {
      setIsEnviando(false);
    }
  };

  const aplicarFastForward = async (payload, msgSucesso) => {
    setIsFastForward(true);
    const loadingToast = toast.loading('Aplicando fast-forward...');
    try {
      const snapshot = await get(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')));
      if (!snapshot.exists()) {
        throw new Error('Nenhum ciclo ativo para simular fast-forward.');
      }

      const ciclo = snapshot.val();
      if (!ciclo?.data_inicio) {
        throw new Error('O ciclo ativo não possui data de início válida.');
      }

      let novaDataInicio = new Date(ciclo.data_inicio);
      if (payload.definirDiaCiclo !== undefined) {
        const diaAlvo = Number(payload.definirDiaCiclo);
        if (!Number.isFinite(diaAlvo) || diaAlvo < 1) {
          throw new Error('definirDiaCiclo deve ser um número >= 1.');
        }
        novaDataInicio = new Date(Date.now() - (diaAlvo - 1) * 24 * 60 * 60 * 1000 - 60 * 1000);
      } else {
        const dias = Number(payload.fastForward?.dias || 0);
        const horas = Number(payload.fastForward?.horas || 0);
        if (!Number.isFinite(dias) || !Number.isFinite(horas)) {
          throw new Error('fastForward.dias/horas inválidos.');
        }
        novaDataInicio = new Date(novaDataInicio.getTime() - (dias * 24 + horas) * 60 * 60 * 1000);
      }

      if (Number.isNaN(novaDataInicio.getTime())) {
        throw new Error('A data de início do ciclo é inválida.');
      }

      await update(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')), { data_inicio: novaDataInicio.toISOString() });
      await CicloService.verificarEstadoDoCiclo(chocadeiraId);
      toast.success(msgSucesso || 'Fast-forward aplicado.', { id: loadingToast });
    } catch (error) {
      toast.error(error?.message || 'Falha ao aplicar fast-forward.', { id: loadingToast });
    } finally {
      setIsFastForward(false);
    }
  };

  const definirDia = async (dia) => {
    const n = Number(dia);
    if (!Number.isFinite(n) || n < 1) {
      toast.error('Informe um dia válido (>= 1).');
      return;
    }
    await aplicarFastForward({ definirDiaCiclo: n }, `Ciclo ajustado para o Dia ${n}.`);
  };

  const avancarTempo = async () => {
    const dias = Number(diasAvancar || 0);
    const horas = Number(horasAvancar || 0);
    if (!Number.isFinite(dias) || !Number.isFinite(horas) || (dias === 0 && horas === 0)) {
      toast.error('Informe dias/horas para avançar.');
      return;
    }
    await aplicarFastForward({ fastForward: { dias, horas } }, `Avançado ${dias} dia(s) e ${horas} hora(s).`);
  };

  const resetarChocadeiraDemo = async () => {
    if (!window.confirm('Criar/resetar CHOC-001? Os dados e o histórico atuais desse equipamento serão substituídos.')) return;

    setIsResetandoDemo(true);
    try {
      const incubacao = getEspecieConfig('galinha').incubacao;
      await set(ref(db, caminhoChocadeira(CHOCADEIRA_DEMONSTRACAO_ID)), {
        sensores: { temperatura: incubacao.tempIdeal, umidade: incubacao.umidIdeal },
        status: { conectado: false },
        ciclos: { ativo: null },
        config: {
          temp_min: incubacao.tempMin,
          temp_max: incubacao.tempMax,
          umid_min: incubacao.umidMin,
          umid_max: incubacao.umidMax,
          temp_alvo: incubacao.tempIdeal,
          umid_alvo: incubacao.umidIdeal,
          viragem_automatica: incubacao.viragemAtiva,
          viragemAtiva: incubacao.viragemAtiva,
          fase_atual: 'incubacao',
        },
        historico: {},
      });
      atualizarChocadeiraId(CHOCADEIRA_DEMONSTRACAO_ID);
      toast.success(`${CHOCADEIRA_DEMONSTRACAO_ID} criada/resetada com sucesso.`);
    } catch (error) {
      console.error('Erro ao criar/resetar chocadeira de demonstração:', error);
      toast.error(error?.message || 'Falha ao criar/resetar a chocadeira.');
    } finally {
      setIsResetandoDemo(false);
    }
  };

  const idValido = validarChocadeiraId(chocadeiraId);

  return (
    <div className="p-5 flex flex-col gap-6 pb-24 min-h-screen bg-eclo-bg">
      <div className="bg-eclo-card p-5 rounded-3xl shadow-md border border-eclo-border">
        <label htmlFor="simulador-chocadeira-id" className="block text-sm font-semibold text-eclo-graphite-dark mb-2">
          ID da Chocadeira simulada
        </label>
        <input
          id="simulador-chocadeira-id"
          list="simulador-chocadeira-opcoes"
          type="text"
          value={chocadeiraId}
          onChange={(event) => atualizarChocadeiraId(event.target.value)}
          placeholder="Use o mesmo ID conectado no painel"
          autoComplete="off"
          className="w-full p-3 border border-eclo-border rounded-xl bg-eclo-bg text-eclo-graphite-dark font-semibold focus:outline-none focus:ring-2 focus:ring-eclo-primary"
        />
        <datalist id="simulador-chocadeira-opcoes">
          <option value={CHOCADEIRA_DEMONSTRACAO_ID} />
          {savedChocadeiraId && savedChocadeiraId !== CHOCADEIRA_DEMONSTRACAO_ID && (
            <option value={savedChocadeiraId} />
          )}
        </datalist>
        {!idValido && <p className="text-sm text-eclo-danger mt-2">Informe um ID válido (letras, números, hífen ou sublinhado).</p>}
        <p className="mt-2 text-xs text-eclo-graphite">
          O simulador e o painel precisam usar o mesmo ID. Abra esta tela pelo botão “Simulador” no painel para preencher o ID automaticamente.
        </p>
        {idValido && (
          <p className="mt-2 text-sm text-eclo-graphite">
            Equipamento alvo: <strong className="text-eclo-graphite-dark">{chocadeiraId}</strong>
          </p>
        )}
        {erroFirebase && <p role="alert" className="mt-2 text-sm text-eclo-danger">{erroFirebase}</p>}
        <button
          type="button"
          onClick={resetarChocadeiraDemo}
          disabled={isResetandoDemo}
          className="w-full mt-3 py-3 rounded-xl border border-eclo-primary/50 text-eclo-graphite-dark font-semibold hover:bg-eclo-primary-soft transition-colors disabled:opacity-50"
        >
          {isResetandoDemo ? 'Criando/resetando...' : 'Criar/Resetar Chocadeira CHOC-001'}
        </button>
      </div>

      <div className="bg-eclo-card p-6 rounded-3xl shadow-md border border-eclo-border">
        <h1 className="text-xl font-bold text-eclo-graphite-dark mb-2 text-center">Painel do Hardware (Teste)</h1>
        <p className="text-sm text-eclo-graphite text-center mb-6">Use este painel para simular sensores e testar a automação do ciclo.</p>

        <div className="flex flex-col gap-4">
          <div>
            <label className="flex items-center gap-2 text-sm font-semibold text-eclo-graphite-dark mb-1">
              <Thermometer size={16} className="text-eclo-danger" /> Temperatura (°C)
            </label>
            <input type="number" step="0.1" value={temp} onChange={(e) => setTemp(e.target.value)} className="w-full p-3 border border-eclo-border rounded-xl text-lg font-bold text-eclo-graphite-dark focus:outline-none focus:ring-2 focus:ring-eclo-primary" />
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-semibold text-eclo-graphite-dark mb-1">
              <Droplets size={16} className="text-blue-500" /> Umidade (%)
            </label>
            <input type="number" value={umid} onChange={(e) => setUmid(e.target.value)} className="w-full p-3 border border-eclo-border rounded-xl text-lg font-bold text-eclo-graphite-dark focus:outline-none focus:ring-2 focus:ring-eclo-primary" />
          </div>

          <div className="flex justify-between items-center bg-eclo-primary-soft/50 p-3 rounded-xl border border-eclo-border mt-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-eclo-graphite-dark">
              <Wifi size={16} /> Status de Conexão
            </label>
            <button onClick={() => setConectado(!conectado)} className={`w-12 h-6 rounded-full transition-colors ${conectado ? 'bg-eclo-primary' : 'bg-gray-300'} flex items-center px-1`}>
              <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${conectado ? 'translate-x-6' : 'translate-x-0'}`}></div>
            </button>
          </div>

          <button onClick={enviarDados} disabled={isEnviando || !idValido} className="mt-2 bg-eclo-primary text-eclo-graphite-dark py-4 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-eclo-primary-hover active:scale-95 transition-all disabled:opacity-50">
            <Send size={20} />
            {isEnviando ? 'Enviando...' : 'Enviar para o App'}
          </button>
        </div>
      </div>

      <div className="bg-eclo-card p-6 rounded-3xl shadow-md border border-eclo-border">
        <div className="flex items-center gap-2 mb-2">
          <FastForward className="text-eclo-primary" size={20} />
          <h2 className="text-lg font-bold text-eclo-graphite-dark">Fast-Forward de Ciclo</h2>
        </div>
        <p className="text-sm text-eclo-graphite mb-4">
          Avance dias/horas para testar a transição automática (ex.: Dia 17 → Dia 18) e confirmar mudança de setpoints e viragem.
        </p>

        <div className="bg-eclo-primary-soft/40 border border-eclo-border rounded-xl p-3 text-sm mb-4 text-eclo-graphite">
          <p><strong className="text-eclo-graphite-dark">Espécie:</strong> {especieConfig.nome}</p>
          <p><strong className="text-eclo-graphite-dark">Dia atual:</strong> {diaAtual ?? '—'} {diaAtual ? `(Fase: ${faseAtual === 'eclosao' ? 'Eclosão' : 'Incubação'})` : ''}</p>
          <p><strong className="text-eclo-graphite-dark">Transferência:</strong> Dia {especieConfig.diaTransferencia}</p>
          <p><strong className="text-eclo-graphite-dark">Setpoints esperados:</strong> {setpoints.temperaturaAlvo.toFixed(1)}°C / {setpoints.umidadeAlvo}% / Viragem {setpoints.viragemAtiva ? 'ON' : 'OFF'}</p>
        </div>

        <div className="flex gap-2 mb-3">
          <button onClick={() => definirDia(17)} disabled={isFastForward || !idValido || !cicloAtivo} className="flex-1 py-2 rounded-lg bg-amber-100 text-amber-800 font-semibold disabled:opacity-50">Ir para Dia 17</button>
          <button onClick={() => definirDia(18)} disabled={isFastForward || !idValido || !cicloAtivo} className="flex-1 py-2 rounded-lg bg-eclo-primary-soft text-eclo-graphite-dark font-semibold disabled:opacity-50 border border-eclo-primary/30">Ir para Dia 18</button>
        </div>

        <div className="grid grid-cols-3 gap-2 items-end mb-3">
          <label className="text-sm">
            <span className="text-eclo-graphite">Definir dia</span>
            <input type="number" min="1" value={diaAlvo} onChange={(e) => setDiaAlvo(e.target.value)} className="mt-1 w-full p-2 border border-eclo-border rounded-lg text-eclo-graphite-dark" />
          </label>
          <button onClick={() => definirDia(diaAlvo)} disabled={isFastForward || !idValido || !cicloAtivo} className="col-span-2 py-2 rounded-lg bg-eclo-primary text-eclo-graphite-dark font-semibold disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-eclo-primary-hover">
            <CalendarClock size={16} /> Definir dia do ciclo
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 items-end">
          <label className="text-sm">
            <span className="text-eclo-graphite">+ Dias</span>
            <input type="number" min="0" value={diasAvancar} onChange={(e) => setDiasAvancar(e.target.value)} className="mt-1 w-full p-2 border border-eclo-border rounded-lg text-eclo-graphite-dark" />
          </label>
          <label className="text-sm">
            <span className="text-eclo-graphite">+ Horas</span>
            <input type="number" min="0" value={horasAvancar} onChange={(e) => setHorasAvancar(e.target.value)} className="mt-1 w-full p-2 border border-eclo-border rounded-lg text-eclo-graphite-dark" />
          </label>
          <button onClick={avancarTempo} disabled={isFastForward || !idValido || !cicloAtivo} className="py-2 rounded-lg bg-eclo-graphite text-white font-semibold disabled:opacity-50 hover:bg-eclo-graphite-dark">
            Avançar
          </button>
        </div>

        {!cicloAtivo && (
          <p className="text-xs text-eclo-warning mt-3">Inicie um ciclo no app para habilitar o fast-forward.</p>
        )}
      </div>
    </div>
  );
}
