// src/pages/Simulador.jsx
import { useState, useEffect } from 'react';
import { Thermometer, Droplets, Wifi, Send, FastForward, CalendarClock } from 'lucide-react';
import { get, ref, update } from 'firebase/database';
import { CicloService } from '../services/CicloService';
import { db } from '../services/firebase';
import { getEspecieConfig, calcularDiaAtual, getSetpointsDaFase, getFasePorDia } from '../utils/config';
import toast from 'react-hot-toast';

export default function Simulador() {
  const [temp, setTemp] = useState('37.5');
  const [umid, setUmid] = useState('60');
  const [conectado, setConectado] = useState(true);
  const [isEnviando, setIsEnviando] = useState(false);
  const [cicloAtivo, setCicloAtivo] = useState(null);
  const [diaAlvo, setDiaAlvo] = useState('17');
  const [diasAvancar, setDiasAvancar] = useState('1');
  const [horasAvancar, setHorasAvancar] = useState('0');
  const [isFastForward, setIsFastForward] = useState(false);

  useEffect(() => {
    const unsub = CicloService.ouvirCicloAtivo((val) => setCicloAtivo(val));
    return () => unsub();
  }, []);

  const especieConfig = getEspecieConfig(cicloAtivo?.especie || 'galinha');
  const diaAtual = cicloAtivo?.data_inicio ? calcularDiaAtual(cicloAtivo.data_inicio, new Date()) : null;
  const faseAtual = diaAtual ? getFasePorDia(diaAtual, especieConfig) : (cicloAtivo?.faseAtual || 'incubacao');
  const setpoints = getSetpointsDaFase(especieConfig, faseAtual);

  const enviarDados = async () => {
    setIsEnviando(true);
    const loadingToast = toast.loading('Enviando dados para o app...');
    try {
      await update(ref(db, 'sensores'), {
        temperatura: Number(temp),
        umidade: Number(umid),
      });
      await update(ref(db, 'status'), { conectado: Boolean(conectado) });
      toast.success('Dados enviados! Olhe o app no celular.', { id: loadingToast });
    } catch {
      toast.error('Falha ao enviar dados.', { id: loadingToast });
    } finally {
      setIsEnviando(false);
    }
  };

  const aplicarFastForward = async (payload, msgSucesso) => {
    setIsFastForward(true);
    const loadingToast = toast.loading('Aplicando fast-forward...');
    try {
      const snapshot = await get(ref(db, 'ciclos/ativo'));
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

      await update(ref(db, 'ciclos/ativo'), { data_inicio: novaDataInicio.toISOString() });
      await CicloService.verificarEstadoDoCiclo();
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

  return (
    <div className="p-5 flex flex-col gap-6 pb-24 min-h-screen bg-eclo-bg">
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

          <button onClick={enviarDados} disabled={isEnviando} className="mt-2 bg-eclo-primary text-eclo-graphite-dark py-4 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-eclo-primary-hover active:scale-95 transition-all disabled:opacity-50">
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
          <button onClick={() => definirDia(17)} disabled={isFastForward || !cicloAtivo} className="flex-1 py-2 rounded-lg bg-amber-100 text-amber-800 font-semibold disabled:opacity-50">Ir para Dia 17</button>
          <button onClick={() => definirDia(18)} disabled={isFastForward || !cicloAtivo} className="flex-1 py-2 rounded-lg bg-eclo-primary-soft text-eclo-graphite-dark font-semibold disabled:opacity-50 border border-eclo-primary/30">Ir para Dia 18</button>
        </div>

        <div className="grid grid-cols-3 gap-2 items-end mb-3">
          <label className="text-sm">
            <span className="text-eclo-graphite">Definir dia</span>
            <input type="number" min="1" value={diaAlvo} onChange={(e) => setDiaAlvo(e.target.value)} className="mt-1 w-full p-2 border border-eclo-border rounded-lg text-eclo-graphite-dark" />
          </label>
          <button onClick={() => definirDia(diaAlvo)} disabled={isFastForward || !cicloAtivo} className="col-span-2 py-2 rounded-lg bg-eclo-primary text-eclo-graphite-dark font-semibold disabled:opacity-50 flex items-center justify-center gap-2 hover:bg-eclo-primary-hover">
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
          <button onClick={avancarTempo} disabled={isFastForward || !cicloAtivo} className="py-2 rounded-lg bg-eclo-graphite text-white font-semibold disabled:opacity-50 hover:bg-eclo-graphite-dark">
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
