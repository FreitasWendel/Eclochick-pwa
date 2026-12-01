// src/pages/History.jsx
import { useState, useEffect } from 'react';
import { Egg, CheckCircle, Calendar, Clock, XCircle } from 'lucide-react';
import { CicloService } from '../services/CicloService';
import { getEspecieConfig, calcularDiaAtual } from '../utils/config';

function formatarData(valor) {
  if (!valor) return '—';
  if (typeof valor === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(valor)) return valor;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const ano = d.getFullYear();
  return `${dia}/${mes}/${ano}`;
}

function normalizarHistorico(item) {
  const especieNome = item.especieNome || item.especie || 'Espécie não informada';
  const ovosIniciais = Number(item.ovosIniciais ?? item.quantidade_ovos ?? 0);
  const ovosEclodidos = Number(item.ovosEclodidos ?? item.ovos_eclodidos ?? 0);
  const taxaEclosao = item.taxaEclosao || item.taxa_sucesso || (ovosIniciais > 0 ? `${((ovosEclodidos / ovosIniciais) * 100).toFixed(1)}%` : '0.0%');
  const dataInicio = item.dataInicio || item.data_inicio;
  const dataFim = item.dataFim || item.data_fim;
  const diasTotais = item.diasTotais ?? null;
  const diasConcluidos = item.diasConcluidos ?? null;
  const status = item.status || 'Concluído';
  return {
    ...item,
    especieNome,
    ovosIniciais,
    ovosEclodidos,
    taxaEclosao,
    dataInicio,
    dataFim,
    diasTotais,
    diasConcluidos,
    status,
  };
}

export default function History({ chocadeiraId }) {
  const [historico, setHistorico] = useState([]);
  const [cicloAtivo, setCicloAtivo] = useState(null);
  const [carregandoHistorico, setCarregandoHistorico] = useState(true);
  const [carregandoCiclo, setCarregandoCiclo] = useState(true);

  useEffect(() => {
    const unsubHistorico = CicloService.ouvirHistorico((lista) => {
      setHistorico((lista || []).map(normalizarHistorico));
      setCarregandoHistorico(false);
    }, chocadeiraId);
    const unsubCiclo = CicloService.ouvirCicloAtivo((ciclo) => {
      setCicloAtivo(ciclo || null);
      setCarregandoCiclo(false);
    }, chocadeiraId);
    return () => {
      if (typeof unsubHistorico === 'function') unsubHistorico();
      if (typeof unsubCiclo === 'function') unsubCiclo();
    };
  }, [chocadeiraId]);

  const carregando = carregandoHistorico || carregandoCiclo;

  if (carregando) {
    return (
      <div className="flex justify-center items-center h-40">
        <p className="text-eclo-graphite font-medium animate-pulse">Carregando histórico...</p>
      </div>
    );
  }

  const cicloAtivoInfo = (() => {
    if (!cicloAtivo) return null;
    const especieConfig = getEspecieConfig(cicloAtivo.especie || 'galinha');
    const diasDecorridos = calcularDiaAtual(cicloAtivo.data_inicio, new Date());
    const diasTotais = especieConfig.diasTotais;
    const progresso = Math.min((diasDecorridos / diasTotais) * 100, 100);
    return {
      especieNome: especieConfig.nome,
      diasDecorridos,
      diasTotais,
      progresso,
      ovosIniciais: Number(cicloAtivo.quantidade_ovos ?? 0),
      dataInicio: cicloAtivo.data_inicio,
    };
  })();

  return (
    <div className="p-4 flex flex-col gap-4 pb-24">
      {cicloAtivoInfo && (
        <div className="bg-eclo-card p-5 rounded-2xl shadow-sm border border-eclo-primary/40 flex flex-col gap-3">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-xs text-eclo-graphite">Incubação atual</p>
              <h2 className="font-bold text-eclo-graphite-dark">{cicloAtivoInfo.especieNome}</h2>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-eclo-primary-soft text-eclo-graphite-dark border border-eclo-primary/30">
              Em andamento
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-eclo-graphite">
            <Calendar size={16} className="text-eclo-graphite/70" />
            <span>Início: {formatarData(cicloAtivoInfo.dataInicio)}</span>
          </div>
          <div className="w-full bg-eclo-border rounded-full h-2.5 overflow-hidden">
            <div className="bg-eclo-primary h-full rounded-full transition-all" style={{ width: `${cicloAtivoInfo.progresso}%` }} />
          </div>
          <div className="flex justify-between text-xs text-eclo-graphite">
            <span>Dia {cicloAtivoInfo.diasDecorridos} de {cicloAtivoInfo.diasTotais}</span>
            <span>{cicloAtivoInfo.ovosIniciais} ovos</span>
          </div>
        </div>
      )}

      {historico.length === 0 ? (
        <div className="flex flex-col justify-center items-center h-64 text-eclo-graphite">
          <Egg size={48} className="mb-4 opacity-50" />
          <p className="font-medium text-center">Nenhuma incubação concluída registrada até o momento.</p>
        </div>
      ) : (
        historico.map((item) => {
          const concluido = item.status !== 'Interrompido';
          return (
            <div
              key={item.id}
              className="bg-eclo-card p-5 rounded-2xl shadow-sm border border-eclo-border flex flex-col gap-3"
            >
              <div className="flex justify-between items-start gap-3">
                <div>
                  <h3 className="font-bold text-eclo-graphite-dark">{item.especieNome}</h3>
                  <div className="flex items-center gap-2 text-sm text-eclo-graphite mt-1">
                    <Calendar size={15} className="text-eclo-graphite/70" />
                    <span>{formatarData(item.dataInicio)} <span className="text-eclo-border">→</span> {formatarData(item.dataFim)}</span>
                  </div>
                </div>
                <span className={`text-xs font-bold px-3 py-1 rounded-full border ${concluido ? 'bg-green-50 text-eclo-success border-green-200' : 'bg-red-50 text-eclo-danger border-red-200'}`}>
                  {concluido ? 'Concluído' : 'Interrompido'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-eclo-graphite">
                <Clock size={14} />
                <span>
                  Duração: {item.diasConcluidos ?? '—'} dia(s)
                  {item.diasTotais ? ` de ${item.diasTotais}` : ''}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-eclo-border">
                <div className="flex flex-col items-center text-center">
                  <div className="bg-eclo-primary-soft p-2 rounded-full mb-1">
                    <Egg size={16} className="text-eclo-primary" />
                  </div>
                  <span className="text-[11px] text-eclo-graphite">Ovos colocados</span>
                  <span className="font-semibold text-eclo-graphite-dark">{item.ovosIniciais}</span>
                </div>
                <div className="flex flex-col items-center text-center">
                  <div className={`${concluido ? 'bg-green-50' : 'bg-red-50'} p-2 rounded-full mb-1`}>
                    {concluido ? <CheckCircle size={16} className="text-eclo-success" /> : <XCircle size={16} className="text-eclo-danger" />}
                  </div>
                  <span className="text-[11px] text-eclo-graphite">Ovos eclodidos</span>
                  <span className="font-semibold text-eclo-graphite-dark">{item.ovosEclodidos}</span>
                </div>
                <div className="flex flex-col items-center text-center">
                  <div className="bg-eclo-primary-soft p-2 rounded-full mb-1">
                    <span className="text-eclo-primary text-xs font-bold">%</span>
                  </div>
                  <span className="text-[11px] text-eclo-graphite">Taxa de eclosão</span>
                  <span className="font-semibold text-eclo-graphite-dark">{item.taxaEclosao}</span>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}