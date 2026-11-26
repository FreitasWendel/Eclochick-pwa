// src/services/NotificationService.js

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
  solicitarPermissao: async () => {
    if (!("Notification" in window)) {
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
    if (!("Notification" in window) || Notification.permission !== "granted") {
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
