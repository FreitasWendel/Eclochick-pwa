import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const databaseMocks = vi.hoisted(() => ({
  get: vi.fn(),
  onValue: vi.fn(),
  ref: vi.fn((_database, path) => ({ path })),
  remove: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@firebase/database', () => databaseMocks);
vi.mock('./firebase', () => ({ db: {} }));

import { readFileSync } from 'node:fs';
import { CicloService } from './CicloService';
import { NotificationService } from './NotificationService';

const fixture = JSON.parse(readFileSync(new URL('../../tests/fixtures/chocadeiras.json', import.meta.url), 'utf8'));
const chocadeiras = fixture.CHOCADEIRAS;
const ids = Object.keys(chocadeiras);

function valorNoCaminho(path) {
  const valor = path.split('/').reduce((atual, chave) => atual?.[chave], fixture);
  return valor ?? null;
}

beforeEach(() => {
  databaseMocks.onValue.mockImplementation((reference, callback) => {
    callback({ val: () => valorNoCaminho(reference.path) });
    return vi.fn();
  });
  databaseMocks.get.mockResolvedValue({ exists: () => false });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('compatibilidade do ciclo com as estruturas fornecidas', () => {
  it.each(ids)('observa o ciclo ativo sem assumir campos opcionais em %s', (id) => {
    const callback = vi.fn();
    const unsubscribe = CicloService.ouvirCicloAtivo(callback, id);
    const cicloEsperado = chocadeiras[id].ciclos?.ativo ?? null;

    expect(callback).toHaveBeenCalledWith(cicloEsperado);
    expect(databaseMocks.ref).toHaveBeenCalledWith({}, `CHOCADEIRAS/${id}/ciclos/ativo`);
    expect(unsubscribe).toEqual(expect.any(Function));
  });

  it.each(ids)('converte histórico ausente em lista vazia para %s', (id) => {
    const callback = vi.fn();

    CicloService.ouvirHistorico(callback, id);

    expect(callback).toHaveBeenCalledWith([]);
    expect(databaseMocks.ref).toHaveBeenCalledWith({}, `CHOCADEIRAS/${id}/historico`);
  });

  it('trata CHOC-002 sem ciclo ativo como estado vazio e não tenta gravar dados', async () => {
    await expect(CicloService.verificarEstadoDoCiclo('CHOC-002')).resolves.toBeNull();

    expect(databaseMocks.get).toHaveBeenCalledTimes(1);
    expect(databaseMocks.ref).toHaveBeenCalledWith({}, 'CHOCADEIRAS/CHOC-002/ciclos/ativo');
    expect(databaseMocks.set).not.toHaveBeenCalled();
    expect(databaseMocks.update).not.toHaveBeenCalled();
    expect(databaseMocks.remove).not.toHaveBeenCalled();
  });

  it('ignora leituras inválidas ao processar alertas do ciclo', async () => {
    const enviar = vi.spyOn(NotificationService, 'enviar').mockResolvedValue(false);
    const avisar = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await CicloService.avaliarEAtualizarEstadoCiclo({
      especie: 'galinha',
      data_inicio: new Date().toISOString(),
      faseAtual: 'incubacao',
      modoAutomatico: false,
      notificacoes: {},
    }, {
      sensores: { temperatura: 10_000_000, umidade: 60 },
      persistir: false,
    });

    expect(avisar).toHaveBeenCalledWith(
      'Leitura inválida ignorada ao processar o ciclo:',
      expect.stringContaining('Temperatura fora da faixa operacional')
    );
    expect(enviar).not.toHaveBeenCalled();
    enviar.mockRestore();
    avisar.mockRestore();
  });
});
