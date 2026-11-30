// src/pages/Config.jsx
import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';

const PREF_KEY = 'eclochick_notificacoes_ativas';

function lerPreferenciaNotificacao() {
  const salvo = localStorage.getItem(PREF_KEY);
  if (salvo === null) return true;
  return salvo === 'true';
}

export default function Config() {
  const [notificacoesAtivas, setNotificacoesAtivas] = useState(lerPreferenciaNotificacao);
  const [permissao, setPermissao] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    localStorage.setItem(PREF_KEY, String(notificacoesAtivas));
  }, [notificacoesAtivas]);

  const alternarNotificacoes = async () => {
    if (!notificacoesAtivas) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        const resultado = await Notification.requestPermission();
        setPermissao(resultado);
      } else if (typeof Notification !== 'undefined') {
        setPermissao(Notification.permission);
      }
      setNotificacoesAtivas(true);
    } else {
      setNotificacoesAtivas(false);
    }
  };

  return (
    <div className="p-5 flex flex-col gap-5 pb-24">
      <div className="bg-eclo-card p-5 rounded-2xl shadow-sm border border-eclo-border flex justify-between items-center">
        <div className="flex items-center gap-3 text-eclo-graphite-dark">
          {notificacoesAtivas ? <Bell size={22} className="text-eclo-primary" /> : <BellOff size={22} className="text-eclo-graphite" />}
          <div>
            <h2 className="font-semibold">Notificações do app</h2>
            <p className="text-xs text-eclo-graphite">
              Preferência local do aplicativo. Permissão do navegador: {permissao}.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={notificacoesAtivas}
          onClick={alternarNotificacoes}
          className={`w-14 h-8 rounded-full transition-colors duration-300 flex items-center px-1 ${notificacoesAtivas ? 'bg-eclo-primary' : 'bg-gray-300'}`}
        >
          <div className={`bg-white w-6 h-6 rounded-full shadow-md transform transition-transform duration-300 ${notificacoesAtivas ? 'translate-x-6' : 'translate-x-0'}`} />
        </button>
      </div>
    </div>
  );
}
