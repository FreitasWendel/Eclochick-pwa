// src/App.jsx
import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { get, ref } from 'firebase/database';
import Layout from './components/Layout';
import Home from './pages/Home';
import History from './pages/History';
import Config from './pages/Config';
import Simulador from './pages/Simulador';
import LoginChocadeira from './pages/LoginChocadeira';
import { db } from './services/firebase';
import {
  CHOCADEIRA_STORAGE_KEY,
  caminhoChocadeira,
  normalizarChocadeiraId,
  obterChocadeiraIdSalva,
  validarChocadeiraId,
} from './services/ChocadeiraService';

function App() {
  const [chocadeiraId, setChocadeiraId] = useState(null);
  const [verificandoAcesso, setVerificandoAcesso] = useState(true);
  const [erroQrCode, setErroQrCode] = useState('');

  useEffect(() => {
    let cancelado = false;

    const verificarAcesso = async () => {
      const idNaUrl = new URLSearchParams(window.location.search).get('id');
      if (idNaUrl === null) {
        setChocadeiraId(obterChocadeiraIdSalva());
        setVerificandoAcesso(false);
        return;
      }

      const id = normalizarChocadeiraId(idNaUrl);
      if (!validarChocadeiraId(id)) {
        setErroQrCode('QR Code inválido: chocadeira não encontrada.');
        setVerificandoAcesso(false);
        return;
      }

      try {
        const snapshot = await get(ref(db, caminhoChocadeira(id)));
        if (cancelado) return;

        if (!snapshot.exists()) {
          setErroQrCode('QR Code inválido: chocadeira não encontrada.');
          return;
        }

        localStorage.setItem(CHOCADEIRA_STORAGE_KEY, id);
        window.history.replaceState({}, '', '/');
        setChocadeiraId(id);
      } catch (error) {
        console.error('Erro ao validar ID recebido pelo QR Code:', error);
        if (!cancelado) {
          setErroQrCode('Não foi possível validar o QR Code. Confira sua conexão e tente novamente.');
        }
      } finally {
        if (!cancelado) setVerificandoAcesso(false);
      }
    };

    void verificarAcesso();
    return () => {
      cancelado = true;
    };
  }, []);

  const conectarChocadeira = (id) => {
    if (window.location.search) window.history.replaceState({}, '', '/');
    setErroQrCode('');
    setChocadeiraId(id);
  };

  const trocarChocadeira = () => {
    localStorage.removeItem(CHOCADEIRA_STORAGE_KEY);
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
        <Route path="/" element={verificandoAcesso
          ? telaCarregamento
          : chocadeiraId
            ? <Layout chocadeiraId={chocadeiraId} onTrocarChocadeira={trocarChocadeira} />
            : <LoginChocadeira onConnected={conectarChocadeira} initialError={erroQrCode} />
        }>
          <Route index element={<Home chocadeiraId={chocadeiraId} />} />
          <Route path="history" element={<History />} />
          <Route path="config" element={<Config />} />
        </Route>
        <Route path="/admin-simulador" element={<Simulador />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
