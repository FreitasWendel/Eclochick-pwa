import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowRight, Moon, QrCode, Sun } from 'lucide-react';
import { get, ref } from 'firebase/database';
import toast from 'react-hot-toast';
import { db } from '../services/firebase';
import {
  CHOCADEIRA_STORAGE_KEY,
  caminhoChocadeira,
  extrairChocadeiraIdDoQr,
  normalizarChocadeiraId,
  validarChocadeiraId,
} from '../services/ChocadeiraService';

const THEME_KEY = 'eclochick_theme';
const QRCodeScannerModal = lazy(() => import('../components/QRCodeScannerModal'));

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function LoginChocadeira({ onConnected, initialError = '' }) {
  const [chocadeiraId, setChocadeiraId] = useState('');
  const [theme, setTheme] = useState(getInitialTheme);
  const [isVerificando, setIsVerificando] = useState(false);
  const [erro, setErro] = useState(initialError);
  const [scannerAberto, setScannerAberto] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'dark' ? '#0f172a' : '#EBB91C'
    );
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const conectar = async (value) => {
    const id = normalizarChocadeiraId(value);
    setChocadeiraId(id);
    setErro('');

    if (!validarChocadeiraId(id)) {
      setErro('Informe um ID de chocadeira válido.');
      return;
    }

    setIsVerificando(true);
    try {
      const snapshot = await get(ref(db, caminhoChocadeira(id)));
      if (!snapshot.exists()) {
        setErro('Chocadeira não encontrada. Verifique o ID cadastrado no banco.');
        return;
      }

      localStorage.setItem(CHOCADEIRA_STORAGE_KEY, id);
      onConnected(id);
    } catch (error) {
      console.error('Erro ao verificar chocadeira:', error);
      setErro('Não foi possível verificar a chocadeira. Confira sua conexão e tente novamente.');
      toast.error('Falha ao conectar à chocadeira.');
    } finally {
      setIsVerificando(false);
    }
  };

  const lerQrCode = (conteudo) => {
    setScannerAberto(false);
    const id = extrairChocadeiraIdDoQr(conteudo);
    if (!validarChocadeiraId(id)) {
      setErro('QR Code inválido. Use o código QR da chocadeira ou digite o ID.');
      return;
    }
    void conectar(id);
  };

  return (
    <main className="min-h-screen bg-eclo-bg text-eclo-graphite-dark flex items-center justify-center p-5">
      <section className="w-full max-w-md bg-eclo-card border border-eclo-border rounded-3xl shadow-xl p-7 sm:p-9">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-full text-eclo-graphite hover:bg-eclo-primary-soft transition-colors"
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
          >
            {theme === 'dark' ? <Sun size={21} /> : <Moon size={21} />}
          </button>
        </div>

        <div className="text-center mb-8">
          <div className="mx-auto mb-4 w-14 h-14 rounded-2xl bg-eclo-primary-soft flex items-center justify-center">
            <span className="text-3xl" aria-hidden="true">🥚</span>
          </div>
          <p className="text-sm font-bold tracking-[0.2em] text-eclo-primary mb-2">ECLOCHICK</p>
          <h1 className="text-2xl sm:text-3xl font-bold">Conectar à Chocadeira</h1>
          <p className="mt-2 text-sm text-eclo-graphite">Informe o ID do equipamento para acessar o painel.</p>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void conectar(chocadeiraId);
          }}
          className="flex flex-col gap-4"
        >
          <label htmlFor="chocadeira-id" className="text-sm font-semibold text-eclo-graphite-dark">
            ID da Chocadeira
          </label>
          <input
            id="chocadeira-id"
            type="text"
            value={chocadeiraId}
            onChange={(event) => {
              setChocadeiraId(normalizarChocadeiraId(event.target.value));
              setErro('');
            }}
            placeholder="Ex: ID_DA_CHOCADEIRA"
            autoComplete="off"
            spellCheck="false"
            aria-invalid={Boolean(erro)}
            aria-describedby={erro ? 'chocadeira-error' : undefined}
            className="w-full p-4 border border-eclo-border rounded-xl bg-eclo-bg text-eclo-graphite-dark text-lg font-semibold tracking-wide focus:outline-none focus:ring-2 focus:ring-eclo-primary"
          />

          {erro && <p id="chocadeira-error" role="alert" className="text-sm text-eclo-danger">{erro}</p>}

          <button
            type="submit"
            disabled={isVerificando}
            className="w-full mt-1 py-4 rounded-xl bg-eclo-primary text-eclo-graphite-dark font-bold flex items-center justify-center gap-2 hover:bg-eclo-primary-hover transition-colors disabled:opacity-60"
          >
            {isVerificando ? 'Verificando...' : 'Entrar'}
            {!isVerificando && <ArrowRight size={19} />}
          </button>
          <button
            type="button"
            onClick={() => setScannerAberto(true)}
            disabled={isVerificando}
            className="w-full py-3 rounded-xl border border-eclo-border text-eclo-graphite-dark font-semibold flex items-center justify-center gap-2 hover:bg-eclo-primary-soft transition-colors disabled:opacity-60"
          >
            <QrCode size={19} />
            Ler QR Code
          </button>
        </form>

      </section>
      {scannerAberto && (
        <Suspense fallback={null}>
          <QRCodeScannerModal
            onClose={() => setScannerAberto(false)}
            onScan={lerQrCode}
          />
        </Suspense>
      )}
    </main>
  );
}
