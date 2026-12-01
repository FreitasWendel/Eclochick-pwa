import { useLayoutEffect, useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ativarChocadeira,
  consultarAtivacao,
  extrairTokenAtivacaoDoFragmento,
} from '../services/activationService';

export default function ActivateChocadeira() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => extrairTokenAtivacaoDoFragmento(location.hash));
  const [chocadeiraId, setChocadeiraId] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [mostrarPins, setMostrarPins] = useState(false);
  const [carregandoCodigo, setCarregandoCodigo] = useState(Boolean(token));
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState(() => (
    token ? '' : 'QR Code sem código de ativação. Solicite um novo QR Code.'
  ));

  useLayoutEffect(() => {
    if (location.hash) navigate('/activate', { replace: true });
  }, [location.hash, navigate]);

  useEffect(() => {
    let cancelado = false;
    if (!token) return () => { cancelado = true; };

    consultarAtivacao(token)
      .then(({ chocadeiraId: id }) => {
        if (!cancelado) setChocadeiraId(id);
      })
      .catch((error) => {
        if (!cancelado) setErro(error.message || 'Código inválido, expirado ou já utilizado.');
      })
      .finally(() => {
        if (!cancelado) setCarregandoCodigo(false);
      });

    return () => {
      cancelado = true;
    };
  }, [token]);

  const concluirAtivacao = async (event) => {
    event.preventDefault();
    setErro('');

    if (!/^\d{8,12}$/.test(pin)) {
      setErro('O PIN deve conter de 8 a 12 dígitos.');
      return;
    }
    if (pin !== confirmPin) {
      setErro('Os PINs não conferem.');
      return;
    }

    setAtivando(true);
    try {
      await ativarChocadeira(token, pin, confirmPin);
      toast.success('Chocadeira ativada com sucesso.');
      navigate('/', { replace: true });
    } catch (error) {
      console.error('Erro ao ativar chocadeira:', error);
      setErro(error.message || 'Não foi possível concluir a ativação.');
    } finally {
      setPin('');
      setConfirmPin('');
      setAtivando(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-eclo-bg p-5 text-eclo-graphite-dark">
      <section className="w-full max-w-md rounded-3xl border border-eclo-border bg-eclo-card p-7 shadow-xl sm:p-9">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-eclo-primary-soft">
            <span className="text-3xl" aria-hidden="true">🥚</span>
          </div>
          <p className="mb-2 text-sm font-bold tracking-[0.2em] text-eclo-primary">ECLOCHICK</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Ativar chocadeira</h1>
          <p className="mt-2 text-sm text-eclo-graphite">
            Crie um PIN pessoal para concluir a ativação deste equipamento.
          </p>
        </div>

        {carregandoCodigo ? (
          <p className="text-center font-semibold">Validando código de ativação...</p>
        ) : erro && !chocadeiraId ? (
          <p role="alert" className="text-center text-sm text-eclo-danger">{erro}</p>
        ) : (
          <>
            <p className="mb-5 rounded-xl bg-eclo-primary-soft p-4 text-center text-sm">
              ID da chocadeira: <strong>{chocadeiraId}</strong>
            </p>
            <form onSubmit={(event) => { void concluirAtivacao(event); }} className="flex flex-col gap-4">
              <label htmlFor="activation-pin" className="text-sm font-semibold">
                Criar PIN numérico
              </label>
              <input
                id="activation-pin"
                type={mostrarPins ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={12}
                autoComplete="new-password"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="PIN de 8 a 12 dígitos"
                className="w-full rounded-xl border border-eclo-border bg-eclo-bg p-4 text-lg font-semibold tracking-wide focus:outline-none focus:ring-2 focus:ring-eclo-primary"
              />

              <label htmlFor="activation-confirm-pin" className="text-sm font-semibold">
                Confirmar PIN
              </label>
              <div className="relative">
                <input
                  id="activation-confirm-pin"
                  type={mostrarPins ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={12}
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="Digite o PIN novamente"
                  className="w-full rounded-xl border border-eclo-border bg-eclo-bg p-4 pr-14 text-lg font-semibold tracking-wide focus:outline-none focus:ring-2 focus:ring-eclo-primary"
                />
                <button
                  type="button"
                  onClick={() => setMostrarPins((atual) => !atual)}
                  aria-label={mostrarPins ? 'Ocultar PINs' : 'Mostrar PINs'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-eclo-graphite hover:bg-eclo-primary-soft"
                >
                  {mostrarPins ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>

              {erro && <p role="alert" className="text-sm text-eclo-danger">{erro}</p>}

              <button
                type="submit"
                disabled={ativando}
                className="mt-1 w-full rounded-xl bg-eclo-primary py-4 font-bold text-eclo-graphite-dark transition-colors hover:bg-eclo-primary-hover disabled:opacity-60"
              >
                {ativando ? 'Ativando...' : 'Criar PIN e ativar'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
