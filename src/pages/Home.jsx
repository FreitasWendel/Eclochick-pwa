// src/pages/Home.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { ref, onValue } from '@firebase/database';
import { db } from '../services/firebase';
import { caminhoChocadeira } from '../services/ChocadeiraService';
import { CicloService } from '../services/CicloService';
import { NotificationService } from '../services/NotificationService';
import { SoundAlertService } from '../services/SoundAlertService';
import { getEspecieConfig, calcularPerdaPeso, classificarPerdaPeso, getSetpointsDaFase } from '../utils/config';
import { obterFaixaOperacionalGlobal, validarLeituraSensor } from '../utils/validacaoLeitura.js';
import { Wifi, Thermometer, Droplets, PlayCircle, CheckCircle, Egg, AlertTriangle, Scale, VolumeX } from 'lucide-react';
import ModalFinalizarCiclo from '../components/ModalFinalizarCiclo';
import ModalIniciarCiclo from '../components/ModalIniciarCiclo';
import toast from 'react-hot-toast';

export default function Home({ chocadeiraId }) {
  const [dados, setDados] = useState({
    temperatura: 0,
    umidade: 0,
    conectado: false,
  });
  const [cicloAtivo, setCicloAtivo] = useState(null);
  const [carregandoCiclo, setCarregandoCiclo] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isModalIniciarOpen, setIsModalIniciarOpen] = useState(false);
  const [isModalFinalizarOpen, setIsModalFinalizarOpen] = useState(false);
  const [pesoTransferencia, setPesoTransferencia] = useState('');
  const [firebaseConectado, setFirebaseConectado] = useState(true);
  const [navegadorOnline, setNavegadorOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [alertasAtivos, setAlertasAtivos] = useState([]);
  const [erroLeituraSensor, setErroLeituraSensor] = useState('');
  const cicloRef = useRef(null);
  const ultimaLeituraRef = useRef(null);
  const dadosRef = useRef(dados);

  useEffect(() => { cicloRef.current = cicloAtivo; }, [cicloAtivo]);
  useEffect(() => { dadosRef.current = dados; }, [dados]);
  useEffect(() => { ultimaLeituraRef.current = Date.now(); }, []);

  const carregarCiclo = useCallback(async ({ silencioso = false } = {}) => {
    if (!silencioso) setCarregandoCiclo(true);
    try {
      const estado = await CicloService.verificarEstadoDoCiclo(chocadeiraId);
      setCicloAtivo(estado);
      if (estado?.pesoTransferenciaBandeja != null) {
        setPesoTransferencia(String(estado.pesoTransferenciaBandeja));
      }
    } catch (error) {
      console.error("Erro ao carregar ciclo:", error);
    } finally {
      if (!silencioso) setCarregandoCiclo(false);
    }
  }, [chocadeiraId]);

  useEffect(() => {
    const inicial = setTimeout(() => { void carregarCiclo(); }, 0);
    const intervalo = setInterval(() => { void carregarCiclo({ silencioso: true }); }, 60_000);

    const sensoresRef = ref(db, caminhoChocadeira(chocadeiraId, 'sensores'));
    const statusRef = ref(db, caminhoChocadeira(chocadeiraId, 'status'));
    const connectedRef = ref(db, '.info/connected');

    const unsubscribeSensores = onValue(sensoresRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const errosLeitura = validarLeituraSensor(data, obterFaixaOperacionalGlobal());
        if (errosLeitura.length) {
          const mensagem = `Leitura de sensor descartada. ${errosLeitura.join(' ')}`;
          setErroLeituraSensor(mensagem);
          console.warn(mensagem);
          toast.error(mensagem, { id: 'leitura-sensor-invalida' });
          return;
        }

        const tempNum = data.temperatura;
        const umidNum = data.umidade;
        setErroLeituraSensor('');
        toast.dismiss('leitura-sensor-invalida');
        ultimaLeituraRef.current = Date.now();
        setDados((prev) => ({ ...prev, temperatura: tempNum, umidade: umidNum }));

        const ciclo = cicloRef.current;
        const especieCfg = getEspecieConfig(ciclo?.especie || 'galinha');
        const fase = ciclo?.faseAtual || 'incubacao';
        const faixa = fase === 'eclosao' ? especieCfg.eclosao : especieCfg.incubacao;
        if (tempNum > faixa.tempMax || (tempNum < faixa.tempMin && tempNum > 0)) {
          toast.error(`Atenção: Temperatura em ${tempNum.toFixed(1)}°C!`, { id: 'alerta-temp', icon: '🌡️' });
        }
        if (umidNum > faixa.umidMax || (umidNum < faixa.umidMin && umidNum > 0)) {
          toast.error(`Atenção: Umidade em ${umidNum.toFixed(0)}%!`, { id: 'alerta-umid', icon: '💧' });
        }
      }
    });

    const unsubscribeStatus = onValue(statusRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        setDados((prev) => ({ ...prev, conectado: data.conectado || false }));
      }
    });

    const unsubscribeConnected = onValue(connectedRef, (snapshot) => {
      setFirebaseConectado(snapshot.val() === true);
    });

    const handleOnline = () => setNavegadorOnline(true);
    const handleOffline = () => setNavegadorOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      clearTimeout(inicial);
      clearInterval(intervalo);
      unsubscribeSensores();
      unsubscribeStatus();
      unsubscribeConnected();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [chocadeiraId, carregarCiclo]);

  const ultimoAlertaNotificadoRef = useRef({});

  const notificarAlertaMobile = async (chave, titulo, mensagem, tipo, vibrar) => {
    const agora = Date.now();
    const ultimo = ultimoAlertaNotificadoRef.current[chave] || 0;
    if (agora - ultimo < 15000) return;
    ultimoAlertaNotificadoRef.current[chave] = agora;

    if (vibrar && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate([400, 200, 400, 200, 400]); } catch { /* iOS/unsupported */ }
    }

    await NotificationService.enviar(titulo, mensagem, {
      tag: `eclochick-${chave}`,
      renotify: true,
    });
  };

  useEffect(() => {
    const avaliarAlertas = () => {
      const ciclo = cicloRef.current;
      const atuais = [];
      if (!ciclo) {
        setAlertasAtivos([]);
        return;
      }

      const semInternet = !navegadorOnline || !firebaseConectado;
      if (semInternet) {
        atuais.push({ tipo: 'warning', chave: 'internet', mensagem: 'Sem conexão com a internet.' });
      }

      const ultima = ultimaLeituraRef.current;
      const semTelemetria = ultima != null && (Date.now() - ultima > 60_000);
      if (semTelemetria) {
        atuais.push({ tipo: 'warning', chave: 'telemetria', mensagem: 'Sem comunicação com o ESP32 (telemetria atrasada).' });
      }

      const especieCfg = getEspecieConfig(ciclo.especie || 'galinha');
      const fase = ciclo.faseAtual || 'incubacao';
      const alvo = getSetpointsDaFase(especieCfg, fase);
      const tempAtual = Number(dadosRef.current.temperatura);
      const umidAtual = Number(dadosRef.current.umidade);

      if (Number.isFinite(tempAtual) && tempAtual > 0 && Math.abs(tempAtual - alvo.temperaturaAlvo) > 0.8) {
        atuais.push({ tipo: 'critical', chave: 'temperatura', mensagem: 'Temperatura fora da faixa segura.', valor: tempAtual });
      }
      if (Number.isFinite(umidAtual) && umidAtual > 0 && Math.abs(umidAtual - alvo.umidadeAlvo) > 10) {
        atuais.push({ tipo: 'critical', chave: 'umidade', mensagem: 'Umidade fora da faixa segura.', valor: umidAtual });
      }

      setAlertasAtivos(atuais);

      if (!SoundAlertService.isMuted()) {
        if (atuais.some((a) => a.tipo === 'critical')) {
          void SoundAlertService.playCritical();
        } else if (atuais.some((a) => a.tipo === 'warning')) {
          void SoundAlertService.playWarning();
        }
      }

      for (const alerta of atuais) {
        const vibrar = alerta.tipo === 'critical' || alerta.chave === 'internet';
        let titulo = '⚠️ Eclochick: Alerta';
        let corpo = alerta.mensagem;
        if (alerta.chave === 'internet') {
          titulo = '⚠️ Eclochick: Sem conexão com a internet';
          corpo = 'Verifique a conexão do celular ou do servidor.';
        } else if (alerta.chave === 'telemetria') {
          titulo = '⚠️ Eclochick: Telemetria atrasada';
          corpo = 'O ESP32 não envia dados há mais de 60 segundos.';
        } else if (alerta.chave === 'temperatura') {
          titulo = `🔥 Alerta Crítico: Temperatura em ${Number(alerta.valor).toFixed(1)} °C`;
          corpo = 'A temperatura está fora da faixa segura da fase atual.';
        } else if (alerta.chave === 'umidade') {
          titulo = `💧 Alerta Crítico: Umidade em ${Number(alerta.valor).toFixed(0)}%`;
          corpo = 'A umidade está fora da faixa segura da fase atual.';
        }
        void notificarAlertaMobile(alerta.chave, titulo, corpo, alerta.tipo, vibrar);
      }
    };

    avaliarAlertas();
    const timer = setInterval(avaliarAlertas, 5000);
    return () => clearInterval(timer);
  }, [firebaseConectado, navegadorOnline, dados.temperatura, dados.umidade, cicloAtivo]);

  const handleIniciarCiclo = async (dadosCiclo) => {
    setIsProcessing(true);
    const loadingToast = toast.loading('Iniciando ciclo...');
    try {
      const payload = typeof dadosCiclo === 'number'
        ? { quantidadeOvos: dadosCiclo, especie: 'galinha' }
        : dadosCiclo;
      await CicloService.iniciarCiclo({ ...payload, chocadeiraId });
      await carregarCiclo();
      setIsModalIniciarOpen(false);
      toast.success('Ciclo iniciado com automação ativa!', { id: loadingToast });
    } catch (error) {
      console.error(error);
      toast.error(`Erro ao iniciar ciclo: ${error?.code || error?.message || 'falha desconhecida'}`, { id: loadingToast });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFinalizarCiclo = async (qtdEclodidos) => {
    setIsProcessing(true);
    const loadingToast = toast.loading('Calculando resultados...');
    try {
      const resultado = await CicloService.finalizarCiclo(qtdEclodidos, { chocadeiraId });
      setCicloAtivo(null);
      setPesoTransferencia('');
      setIsModalFinalizarOpen(false);
      toast.success(`Ciclo finalizado! Eficiência: ${resultado.taxa_sucesso}`, { id: loadingToast, duration: 5000 });
    } catch (error) {
      console.error(error);
      toast.error('Erro ao finalizar ciclo.', { id: loadingToast });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRegistrarPeso = async () => {
    const peso = Number(String(pesoTransferencia).replace(',', '.'));
    if (!Number.isFinite(peso) || peso <= 0) {
      toast.error('Informe um peso de transferência válido.');
      return;
    }
    try {
      await CicloService.registrarPesoTransferencia(peso, chocadeiraId);
      toast.success('Peso de transferência registrado.');
      await carregarCiclo();
    } catch (error) {
      console.error(error);
      toast.error('Erro ao registrar peso de transferência.');
    }
  };

  const especieConfig = getEspecieConfig(cicloAtivo?.especie || 'galinha');
  const diasDecorridos = cicloAtivo?.diasDecorridos || 0;
  const diasTotais = cicloAtivo?.diasTotais || especieConfig.diasTotais;
  const diaTransferencia = cicloAtivo?.diaTransferencia || especieConfig.diaTransferencia;
  const progresso = Math.min((diasDecorridos / diasTotais) * 100, 100);
  const diasRestantes = Math.max(diasTotais - diasDecorridos, 0);
  const faseAtual = cicloAtivo?.faseAtual || 'incubacao';
  const faseConfig = faseAtual === 'eclosao' ? especieConfig.eclosao : especieConfig.incubacao;

  const tempForaDoPadrao = Number(dados.temperatura) > faseConfig.tempMax || (Number(dados.temperatura) < faseConfig.tempMin && Number(dados.temperatura) > 0);
  const umidForaDoPadrao = Number(dados.umidade) > faseConfig.umidMax || (Number(dados.umidade) < faseConfig.umidMin && Number(dados.umidade) > 0);

  const perdaPeso = calcularPerdaPeso(cicloAtivo?.pesoInicialBandeja, cicloAtivo?.pesoTransferenciaBandeja ?? pesoTransferencia);
  const classificacaoPerda = classificarPerdaPeso(perdaPeso, especieConfig.perdaPesoMeta);
  const perdaLabel = {
    ideal: 'Dentro da faixa ideal da Embrapa (11% a 13%).',
    abaixo: 'Abaixo do ideal: possível umidade muito alta.',
    acima: 'Acima do ideal: possível umidade muito baixa.',
    indisponivel: 'Informe os pesos para calcular a perda.',
  }[classificacaoPerda];
  const perdaCor = {
    ideal: 'text-eclo-success bg-green-50 border-green-200',
    abaixo: 'text-eclo-warning bg-amber-50 border-amber-200',
    acima: 'text-eclo-danger bg-red-50 border-red-200',
    indisponivel: 'text-eclo-graphite bg-gray-50 border-eclo-border',
  }[classificacaoPerda];

  return (
    <div className="p-5 flex flex-col gap-6 pb-24">
      {alertasAtivos.length > 0 && (
        <div className={`rounded-2xl border px-4 py-3 text-sm flex items-start gap-3 ${alertasAtivos.some((a) => a.tipo === 'critical') ? 'bg-red-50 border-red-200 text-eclo-danger' : 'bg-amber-50 border-amber-200 text-eclo-warning'}`}>
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Alerta do sistema</p>
            <ul className="list-disc pl-5">
              {alertasAtivos.map((a, i) => <li key={`${a.mensagem}-${i}`}>{a.mensagem}</li>)}
            </ul>
            {SoundAlertService.isMuted() && (
              <p className="mt-1 text-xs flex items-center gap-1 opacity-80"><VolumeX size={12} /> Alarme sonoro silenciado</p>
            )}
          </div>
        </div>
      )}

      {erroLeituraSensor && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-eclo-danger">
          {erroLeituraSensor}
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        <div className={`flex items-center gap-2 px-4 py-2 rounded-full border shadow-sm text-sm font-medium ${dados.conectado ? 'bg-eclo-card border-eclo-border text-eclo-graphite-dark' : 'bg-red-50 border-red-200 text-eclo-danger'}`}>
          <span>{dados.conectado ? 'Dispositivo conectado' : 'Dispositivo offline'}</span>
          <Wifi size={16} className={dados.conectado ? 'text-eclo-graphite-dark' : 'text-eclo-danger'} />
        </div>

        <button
          onClick={() => {
            if (cicloAtivo) {
              const confirmar = window.confirm('Já existe um ciclo ativo. Iniciar um novo ciclo irá substituir o ciclo atual. Deseja continuar?');
              if (!confirmar) return;
            }
            setIsModalIniciarOpen(true);
          }}
          disabled={isProcessing || carregandoCiclo}
          className="flex items-center gap-2 px-4 py-2 rounded-full border border-eclo-primary bg-eclo-card text-eclo-graphite-dark text-sm font-semibold shadow-sm hover:bg-eclo-primary-soft transition-all active:scale-95 disabled:opacity-50"
        >
          <PlayCircle size={16} className="text-eclo-primary" />
          Iniciar novo ciclo
        </button>
      </div>

      <div className={`p-6 rounded-3xl shadow-md flex flex-col items-center transition-colors duration-500 ${cicloAtivo ? 'bg-eclo-primary text-eclo-graphite-dark' : 'bg-eclo-graphite text-white'}`}>
        <span className="text-lg font-medium">Período de incubação</span>

        {carregandoCiclo ? (
          <div className="flex flex-col items-center py-8 gap-3">
            <div className="w-10 h-10 border-4 border-eclo-graphite-dark/30 border-t-eclo-graphite-dark rounded-full animate-spin" />
            <span className="text-sm opacity-90">Carregando ciclo...</span>
          </div>
        ) : cicloAtivo ? (
          <>
            <span className="text-6xl font-bold my-2">{diasDecorridos}</span>
            <span className="text-sm font-medium">dias de incubação ({especieConfig.nome})</span>

            <div className="w-full bg-eclo-graphite-dark/20 rounded-full h-3 mt-6 mb-2 overflow-hidden">
              <div className="bg-eclo-graphite-dark h-full rounded-full transition-all duration-500 ease-out" style={{ width: `${progresso}%` }}></div>
            </div>
            <span className="text-xs font-medium">
              {diasRestantes > 0
                ? `Faltam ${diasRestantes} dias para o nascimento (total ${diasTotais})`
                : "Pronto para eclosão! Finalize o ciclo."}
            </span>

            <div className="flex items-center gap-2 mt-4 bg-eclo-graphite-dark/15 px-3 py-1 rounded-full text-sm font-medium">
              <Egg size={16} />
              <span>{cicloAtivo.quantidade_ovos} ovos • {faseAtual === 'eclosao' ? 'Eclosão' : 'Incubação'}</span>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center py-6">
            <span className="text-xl font-medium mb-4">Nenhum ciclo ativo</span>
            <button
              onClick={() => setIsModalIniciarOpen(true)}
              disabled={isProcessing}
              className="flex items-center gap-2 bg-eclo-primary text-eclo-graphite-dark px-6 py-3 rounded-full font-bold shadow-lg hover:bg-eclo-primary-hover transition-all active:scale-95 disabled:opacity-50"
            >
              <PlayCircle size={20} />
              {isProcessing ? 'Iniciando...' : 'Iniciar Ciclo'}
            </button>
          </div>
        )}
      </div>

      {cicloAtivo && diasDecorridos >= diaTransferencia && (
        <div className="bg-eclo-card p-4 rounded-2xl shadow-sm border border-eclo-border flex flex-col gap-3">
          <div className="flex items-center gap-2 text-eclo-graphite-dark font-semibold">
            <Scale size={18} className="text-eclo-primary" />
            <h3>Peso na transferência</h3>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={pesoTransferencia}
              onChange={(e) => setPesoTransferencia(e.target.value)}
              placeholder="Peso (g)"
              className="flex-1 p-3 border border-eclo-border rounded-xl focus:outline-none focus:ring-2 focus:ring-eclo-primary text-eclo-graphite-dark"
            />
            <button
              onClick={handleRegistrarPeso}
              className="px-4 py-3 rounded-xl bg-eclo-primary text-eclo-graphite-dark font-semibold hover:bg-eclo-primary-hover"
            >
              Salvar
            </button>
          </div>
          <div className={`border rounded-xl p-3 text-sm ${perdaCor}`}>
            <p className="font-semibold">Perda: {perdaPeso == null ? '—' : `${perdaPeso.toFixed(2)}%`}</p>
            <p className="text-xs">{perdaLabel}</p>
          </div>
        </div>
      )}

      {cicloAtivo && diasDecorridos >= diasTotais && (
        <button
          onClick={() => setIsModalFinalizarOpen(true)}
          disabled={isProcessing}
          className="flex items-center justify-center gap-2 w-full bg-eclo-primary text-eclo-graphite-dark py-4 rounded-2xl font-bold shadow-md hover:bg-eclo-primary-hover transition-all active:scale-95"
        >
          <CheckCircle size={20} />
          Registrar Fim do Ciclo
        </button>
      )}

      <div className="grid grid-cols-2 gap-5">
        <div className={`p-6 rounded-2xl shadow-sm flex flex-col items-center justify-center gap-2 transition-colors duration-300 border ${tempForaDoPadrao ? 'bg-red-50 border-red-200' : 'bg-eclo-card border-eclo-border'}`}>
          <span className="font-semibold text-eclo-graphite-dark">Temperatura</span>
          <Thermometer size={32} className={tempForaDoPadrao ? 'text-eclo-danger animate-pulse' : 'text-eclo-danger'} />
          <span className="text-2xl font-bold text-eclo-graphite-dark">{Number(dados.temperatura).toFixed(1).replace('.', ',')} °C</span>
          {tempForaDoPadrao && (
            <div className="flex items-center gap-1 text-eclo-danger mt-1">
              <AlertTriangle size={12} />
              <span className="text-xs font-bold">Fora do ideal</span>
            </div>
          )}
        </div>

        <div className={`p-6 rounded-2xl shadow-sm flex flex-col items-center justify-center gap-2 transition-colors duration-300 border ${umidForaDoPadrao ? 'bg-red-50 border-red-200' : 'bg-eclo-card border-eclo-border'}`}>
          <span className="font-semibold text-eclo-graphite-dark">Umidade</span>
          <Droplets size={32} className={umidForaDoPadrao ? 'text-eclo-danger animate-pulse' : 'text-blue-500'} />
          <span className="text-2xl font-bold text-eclo-graphite-dark">{Number(dados.umidade).toFixed(1).replace('.', ',')}%</span>
          {umidForaDoPadrao && (
            <div className="flex items-center gap-1 text-eclo-danger mt-1">
              <AlertTriangle size={12} />
              <span className="text-xs font-bold">Fora do ideal</span>
            </div>
          )}
        </div>
      </div>

      <ModalIniciarCiclo
        isOpen={isModalIniciarOpen}
        onClose={() => setIsModalIniciarOpen(false)}
        onConfirm={handleIniciarCiclo}
      />

      <ModalFinalizarCiclo
        isOpen={isModalFinalizarOpen}
        onClose={() => setIsModalFinalizarOpen(false)}
        onConfirm={handleFinalizarCiclo}
        totalOvos={cicloAtivo?.quantidade_ovos || 0}
      />
    </div>
  );
}