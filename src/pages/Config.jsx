import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightLeft, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';

export default function Config({ chocadeiraId, onTrocarChocadeira }) {
  const navigate = useNavigate();
  const [encerrando, setEncerrando] = useState(false);

  const encerrarSessao = async () => {
    setEncerrando(true);
    try {
      await onTrocarChocadeira();
      toast.success('Sessão encerrada.');
      navigate('/', { replace: true });
    } catch (error) {
      console.error('Erro ao encerrar sessão:', error);
      toast.error('Não foi possível encerrar a sessão. Tente novamente.');
    } finally {
      setEncerrando(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 p-5 pb-24">
      <section className="rounded-2xl border border-eclo-border bg-eclo-card p-5 shadow-sm">
        <p className="text-sm font-medium text-eclo-graphite">Chocadeira conectada</p>
        <p className="mt-2 text-2xl font-bold tracking-wide text-eclo-graphite-dark" aria-label="ID da chocadeira">
          {chocadeiraId}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => { void encerrarSessao(); }}
          disabled={encerrando}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-eclo-primary px-4 py-3 font-semibold text-eclo-graphite-dark transition-colors hover:bg-eclo-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <ArrowRightLeft size={18} />
          Trocar ID da Chocadeira
        </button>
        <button
          type="button"
          onClick={() => { void encerrarSessao(); }}
          disabled={encerrando}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-eclo-border bg-eclo-card px-4 py-3 font-semibold text-eclo-graphite-dark transition-colors hover:bg-eclo-primary-soft disabled:cursor-not-allowed disabled:opacity-60"
        >
          <LogOut size={18} />
          Sair da Conta
        </button>
      </section>
    </div>
  );
}
