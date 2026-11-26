// src/components/Layout.jsx
import { useEffect, useState } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { Bell, Home, Activity, Settings, Volume2, VolumeX, Moon, Sun } from 'lucide-react';
import { SoundAlertService } from '../services/SoundAlertService';
import { NotificationService } from '../services/NotificationService';

const THEME_KEY = 'eclochick_theme';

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

export default function Layout() {
  const location = useLocation();
  const [somAtivo, setSomAtivo] = useState(!SoundAlertService.isMuted());
  const [theme, setTheme] = useState(getInitialTheme);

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
    await NotificationService.solicitarPermissao();
    const muted = SoundAlertService.toggleMute();
    const ativo = !muted;
    setSomAtivo(ativo);
    if (ativo) {
      await SoundAlertService.playTest();
    }
  };

  return (
    <div className="flex flex-col h-screen bg-eclo-bg text-eclo-graphite-dark">
      <header className="bg-eclo-primary text-eclo-graphite-dark p-6 pt-10 rounded-b-3xl flex justify-between items-center shadow-md">
        <h1 className="text-2xl font-bold">{getTitle()}</h1>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={alternarTema}
            className="p-2 rounded-full hover:bg-eclo-graphite-dark/10 transition-colors"
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo noturno'}
            title={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo noturno'}
          >
            {theme === 'dark' ? <Sun size={24} /> : <Moon size={24} />}
          </button>
          <button
            type="button"
            onClick={alternarSom}
            className="p-2 rounded-full hover:bg-eclo-graphite-dark/10 transition-colors"
            aria-label={somAtivo ? 'Silenciar alarme sonoro' : 'Ativar alarme sonoro'}
            title={somAtivo ? 'Silenciar alarme sonoro' : 'Ativar alarme sonoro'}
          >
            {somAtivo ? <Volume2 size={24} /> : <VolumeX size={24} />}
          </button>
          {location.pathname === '/' && <Bell size={24} className="text-eclo-graphite-dark" />}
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
    </div>
  );
}
