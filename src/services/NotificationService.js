// src/services/NotificationService.js

const PREFERENCE_KEY = 'eclochick_notificacoes_ativas';

function preferenciaAtiva() {
  return localStorage.getItem(PREFERENCE_KEY) === 'true'
    && typeof Notification !== 'undefined'
    && Notification.permission === 'granted';
}

function salvarPreferencia(ativa) {
  localStorage.setItem(PREFERENCE_KEY, String(ativa));
}

async function enviarViaServiceWorker(titulo, options) {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (reg && reg.showNotification) {
      await reg.showNotification(titulo, options);
      return true;
    }
  } catch (error) {
    console.warn('Falha ao enviar notificação via Service Worker.', error);
  }
  return false;
}

export const NotificationService = {
  preferenciaAtiva,

  ativar: async () => {
    const permitida = await NotificationService.solicitarPermissao();
    salvarPreferencia(permitida);
    return permitida;
  },

  desativar: () => salvarPreferencia(false),

  solicitarPermissao: async () => {
    if (typeof Notification === 'undefined') {
      console.log("Este navegador não suporta notificações.");
      return false;
    }

    if (Notification.permission === "granted") {
      return true;
    }

    if (Notification.permission === "denied") {
      console.warn("Permissão de notificação foi negada pelo usuário.");
      return false;
    }

    const permission = await Notification.requestPermission();
    return permission === "granted";
  },

  enviar: async (titulo, mensagem, opcoes = {}) => {
    if (!preferenciaAtiva()) return false;
    if (typeof Notification === 'undefined' || Notification.permission !== "granted") {
      console.warn("Permissão de notificação não concedida.");
      return false;
    }

    const options = {
      body: mensagem,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      vibrate: [200, 100, 200],
      tag: opcoes.tag || 'alerta-eclochick',
      renotify: true,
      requireInteraction: true,
      ...opcoes,
    };

    const enviadoViaSW = await enviarViaServiceWorker(titulo, options);
    if (enviadoViaSW) return true;

    try {
      new Notification(titulo, options);
      return true;
    } catch (error) {
      console.warn("Falha ao enviar notificação.", error);
      return false;
    }
  }
};
