// src/App.jsx
import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { onIdTokenChanged } from '@firebase/auth';
import Layout from './components/Layout';
import Home from './pages/Home';
import History from './pages/History';
import Config from './pages/Config';
import Simulador from './pages/Simulador';
import LoginChocadeira from './pages/LoginChocadeira';
import ActivateChocadeira from './pages/ActivateChocadeira';
import { auth } from './services/firebase';
import { encerrarSessao, obterChocadeiraDaSessao } from './services/authService';
import {
  normalizarChocadeiraId,
  validarChocadeiraId,
} from './services/ChocadeiraService';

const simuladorDisponivel = import.meta.env.DEV
  && import.meta.env.VITE_SIMULATOR_ENABLED === 'true'
  && Boolean(import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST);
const LEGACY_CHOCADEIRA_ID_KEY = 'eclochick_chocadeira_id';

function getInitialQrState() {
  const idNaUrl = new URLSearchParams(window.location.search).get('id');
  if (idNaUrl === null) return { id: '', error: '' };
  const id = normalizarChocadeiraId(idNaUrl);
  return validarChocadeiraId(id)
    ? { id, error: '' }
    : { id: '', error: 'QR Code inválido. Informe um ID válido e autentique com o PIN.' };
}

function App() {
  const [chocadeiraId, setChocadeiraId] = useState(null);
  const [verificandoAcesso, setVerificandoAcesso] = useState(true);
  const [qrState] = useState(getInitialQrState);
  const [erroQrCode, setErroQrCode] = useState(qrState.error);

  useEffect(() => {
    let cancelado = false;
    localStorage.removeItem(LEGACY_CHOCADEIRA_ID_KEY);

    if (new URLSearchParams(window.location.search).has('id')) {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    }

    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (cancelado) return;
      if (!user) {
        setChocadeiraId(null);
        setVerificandoAcesso(false);
        return;
      }

      try {
        const idAutenticado = await obterChocadeiraDaSessao(user);
        if (cancelado) return;
        if (!idAutenticado) {
          await encerrarSessao();
          setChocadeiraId(null);
          setErroQrCode('Sessão inválida. Informe o ID e o PIN novamente.');
        } else {
          setChocadeiraId(idAutenticado);
          setErroQrCode('');
        }
      } catch (error) {
        console.error('Erro ao verificar sessão autenticada:', error);
        if (!cancelado) {
          setChocadeiraId(null);
          setErroQrCode('Não foi possível verificar a sessão. Tente novamente.');
        }
      } finally {
        if (!cancelado) setVerificandoAcesso(false);
      }
    });

    return () => {
      cancelado = true;
      unsubscribe();
    };
  }, []);

  const conectarChocadeira = (id) => {
    setErroQrCode('');
    setChocadeiraId(id);
  };

  const trocarChocadeira = async () => {
    await encerrarSessao();
    setErroQrCode('');
    setChocadeiraId(null);
  };

  const telaCarregamento = (
    <main className="flex min-h-screen items-center justify-center bg-eclo-bg text-eclo-graphite-dark">
      <p className="animate-pulse font-semibold">Verificando acesso à chocadeira...</p>
    </main>
  );

  return (
    <BrowserRouter>
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: '#3A3A3A',
            color: '#fff',
            borderRadius: '12px',
            fontSize: '14px',
            fontWeight: '500',
          },
          success: {
            iconTheme: { primary: '#2E7D32', secondary: '#fff' },
          },
          error: {
            iconTheme: { primary: '#C62828', secondary: '#fff' },
          },
        }}
      />

      <Routes>
        <Route path="/activate" element={<ActivateChocadeira />} />
        <Route path="/" element={verificandoAcesso
          ? telaCarregamento
          : chocadeiraId
            ? <Layout
              chocadeiraId={chocadeiraId}
              onTrocarChocadeira={trocarChocadeira}
              simuladorDisponivel={simuladorDisponivel}
            />
            : <LoginChocadeira
              key={erroQrCode}
              onConnected={conectarChocadeira}
              initialError={erroQrCode}
              initialId={qrState.id}
            />
        }>
          <Route index element={<Home chocadeiraId={chocadeiraId} />} />
          <Route path="history" element={<History chocadeiraId={chocadeiraId} />} />
          <Route
            path="config"
            element={<Config chocadeiraId={chocadeiraId} onTrocarChocadeira={trocarChocadeira} />}
          />
        </Route>
        {simuladorDisponivel && (
          <Route
            path="/admin-simulador"
            element={chocadeiraId ? <Simulador chocadeiraId={chocadeiraId} /> : <Navigate to="/" replace />}
          />
        )}
      </Routes>
    </BrowserRouter>
  );
}

export default App;
