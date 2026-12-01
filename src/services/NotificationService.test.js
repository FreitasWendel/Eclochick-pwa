import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from './NotificationService';

function stubLocalStorage() {
  const values = new Map();
  const storage = {
    getItem: vi.fn((key) => values.get(key) ?? null),
    setItem: vi.fn((key, value) => values.set(key, String(value))),
  };
  vi.stubGlobal('localStorage', storage);
  return storage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NotificationService', () => {
  it('starts disabled until the user opts in', () => {
    stubLocalStorage();

    expect(NotificationService.preferenciaAtiva()).toBe(false);
  });

  it('requests browser permission before saving notifications as enabled', async () => {
    const storage = stubLocalStorage();
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });

    await expect(NotificationService.ativar()).resolves.toBe(true);

    expect(requestPermission).toHaveBeenCalledOnce();
    expect(storage.setItem).toHaveBeenCalledWith('eclochick_notificacoes_ativas', 'true');
  });

  it('keeps notifications disabled when browser permission is denied', async () => {
    const storage = stubLocalStorage();
    const requestPermission = vi.fn().mockResolvedValue('denied');
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });

    await expect(NotificationService.ativar()).resolves.toBe(false);

    expect(storage.setItem).toHaveBeenCalledWith('eclochick_notificacoes_ativas', 'false');
  });

  it('does not send application notifications when the preference is disabled', async () => {
    const storage = stubLocalStorage();
    storage.setItem('eclochick_notificacoes_ativas', 'false');
    vi.stubGlobal('Notification', { permission: 'granted' });

    await expect(NotificationService.enviar('Alerta', 'Mensagem')).resolves.toBe(false);
  });

  it('does not report notifications as active when browser permission is denied', () => {
    const storage = stubLocalStorage();
    storage.setItem('eclochick_notificacoes_ativas', 'true');
    vi.stubGlobal('Notification', { permission: 'denied' });

    expect(NotificationService.preferenciaAtiva()).toBe(false);
  });
});
