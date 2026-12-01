// src/components/Layout.jsx
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Outlet, NavLink, useLocation } from 'react-router-dom';
import { BellOff, BellRing, Home, Activity, Settings, Volume2, VolumeX, Moon, Sun, QrCode } from 'lucide-react';
import { SoundAlertService } from '../services/SoundAlertService';
import { NotificationService } from '../services/NotificationService';
import toast from 'react-hot-toast';

const THEME_KEY = 'eclochick_theme';
const QRCodeChocadeiraModal = lazy(() => import('./QRCodeChocadeiraModal'));

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function applyTheme(theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0f172a' : '#EBB91C');
  }
}

export default function Layout({ chocadeiraId, simuladorDisponivel }) {
  const location = useLocation();
  const [somAtivo, setSomAtivo] = useState(!SoundAlertService.isMuted());
  const [theme, setTheme] = useState(getInitialTheme);
  const [notificacoesAtivas, setNotificacoesAtivas] = useState(() => NotificationService.preferenciaAtiva());
  const [qrCodeAberto, setQrCodeAberto] = useState(false);

  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const alternarTema = () => {
    setTheme((atual) => (atual === 'dark' ? 'light' : 'dark'));
  };

  const getTitle = () => {
    if (location.pathname === '/history') return 'Histórico de Incubação';
    if (location.pathname === '/config') return 'Configurações';
    return 'Eclochick';
  };

  const alternarSom = async () => {
    await SoundAlertService.unlockAudio();
    const muted = SoundAlertService.toggleMute();
    const ativo = !muted;
    setSomAtivo(ativo);
    if (ativo) {
      await SoundAlertService.playTest();
    }
  };

  const alternarNotificacoes = async () => {
    if (notificacoesAtivas) {
      NotificationService.desativar();
      setNotificacoesAtivas(false);
      toast('Notificações desativadas');
      return;
    }

    try {
      const ativadas = await NotificationService.ativar();
      setNotificacoesAtivas(ativadas);
      if (ativadas) {
        toast.success('Notificações ativadas');
      } else {
        toast.error('Permita notificações no navegador para ativá-las.');
      }
    } catch (error) {
      console.error('Erro ao ativar notificações:', error);
      toast.error('Não foi possível ativar as notificações.');
    }
  };

  return (
    <div className="flex flex-col h-screen bg-eclo-bg text-eclo-graphite-dark">
      <header className="bg-eclo-primary text-eclo-graphite-dark px-5 py-5 pt-8 rounded-b-3xl shadow-md">
        <div className="flex justify-between items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold">{getTitle()}</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={alternarTema}
              className="p-2 rounded-full hover:bg-eclo-graphite-dark/10 transition-colors cursor-pointer touch-manipulation"
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo noturno'}
              title={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo noturno'}
            >
              {theme === 'dark' ? <Sun size={21} /> : <Moon size={21} />}
            </button>
            <button
              type="button"
              onClick={alternarSom}
              className="p-2 rounded-full hover:bg-eclo-graphite-dark/10 transition-colors cursor-pointer touch-manipulation"
              aria-label={somAtivo ? 'Silenciar alarme sonoro' : 'Ativar alarme sonoro'}
              title={somAtivo ? 'Silenciar alarme sonoro' : 'Ativar alarme sonoro'}
            >
              {somAtivo ? <Volume2 size={21} /> : <VolumeX size={21} />}
            </button>
            <button
              type="button"
              onClick={() => { void alternarNotificacoes(); }}
              className={`p-2 rounded-full hover:bg-eclo-graphite-dark/10 transition-colors cursor-pointer touch-manipulation ${notificacoesAtivas ? 'text-eclo-graphite-dark' : 'text-eclo-graphite/50 opacity-60'}`}
              aria-label={notificacoesAtivas ? 'Desativar notificações' : 'Ativar notificações'}
              title={notificacoesAtivas ? 'Desativar notificações' : 'Ativar notificações'}
            >
              {notificacoesAtivas ? <BellRing size={21} /> : <BellOff size={21} />}
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">ID: {chocadeiraId}</span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setQrCodeAberto(true)}
              className="flex items-center gap-1 rounded-full border border-eclo-graphite-dark/30 px-3 py-1 font-semibold hover:bg-eclo-graphite-dark/10 transition-colors"
            >
              <QrCode size={14} />
              QR Code da Chocadeira
            </button>
            {simuladorDisponivel && (
              <Link
                to={`/admin-simulador?id=${encodeURIComponent(chocadeiraId)}`}
                className="px-3 py-1 rounded-full border border-eclo-graphite-dark/30 font-semibold hover:bg-eclo-graphite-dark/10 transition-colors"
              >
                Simulador
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto pb-20">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 w-full bg-eclo-card border-t border-eclo-border flex justify-around py-3 shadow-lg">
        <NavLink
          to="/"
          className={({ isActive }) => `flex flex-col items-center ${isActive ? 'text-eclo-primary' : 'text-eclo-graphite'}`}
        >
          <Home size={24} />
          <span className="text-xs mt-1 font-medium">Início</span>
        </NavLink>

        <NavLink
          to="/history"
          className={({ isActive }) => `flex flex-col items-center ${isActive ? 'text-eclo-primary' : 'text-eclo-graphite'}`}
        >
          <Activity size={24} />
          <span className="text-xs mt-1 font-medium">Histórico</span>
        </NavLink>

        <NavLink
          to="/config"
          className={({ isActive }) => `flex flex-col items-center ${isActive ? 'text-eclo-primary' : 'text-eclo-graphite'}`}
        >
          <Settings size={24} />
          <span className="text-xs mt-1 font-medium">Configurações</span>
        </NavLink>
      </nav>

      {qrCodeAberto && (
        <Suspense fallback={null}>
          <QRCodeChocadeiraModal
            isOpen
            onClose={() => setQrCodeAberto(false)}
            chocadeiraId={chocadeiraId}
          />
        </Suspense>
      )}
    </div>
  );
}
