
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, ref, remove, set, update } from 'firebase/database';
import { criarHashPin } from '../api/_lib/pin.js';

const [emulatorHost, emulatorPort] = (
  process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000'
).split(':');

const rules = readFileSync(
  new URL('../database.rules.json', import.meta.url),
  'utf8'
);

const dadosTeste = JSON.parse(
  readFileSync(new URL('./fixtures/chocadeiras.json', import.meta.url), 'utf8')
);

const chocadeirasTeste = dadosTeste.CHOCADEIRAS;
const idsTeste = Object.keys(chocadeirasTeste);

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-eclochick-rules',
    database: {
      host: emulatorHost,
      port: Number(emulatorPort) || 9000,
      rules,
    },
  });
}, 30000);

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearDatabase();

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.database();

    await set(ref(database, 'CHOCADEIRAS'), chocadeirasTeste);

    const pinsUsados = new Set();

    for (const id of idsTeste) {
      let pin;

      do {
        pin = String(randomInt(10000000, 100000000));
      } while (pinsUsados.has(pin));

      pinsUsados.add(pin);

      const credencial = await criarHashPin(pin);

      await set(ref(database, `ACCESS_CREDENTIALS/${id}`), {
        ...credencial,
        active: true,
        credentialVersion: 1,
        updatedAt: new Date().toISOString(),
      });
    }
  });
});

function bancoAutenticado(id, claims = {
  chocadeiraId: id,
  credentialVersion: 1,
}) {
  return testEnv.authenticatedContext(id, claims).database();
}

describe('Realtime Database web access rules with the supplied test records', () => {
  it('lets each active owner read their own sensors, status, cycle and history paths', async () => {
    for (const id of idsTeste) {
      const database = bancoAutenticado(id);

      await assertSucceeds(get(ref(database, `CHOCADEIRAS/${id}/sensores`)));
      await assertSucceeds(get(ref(database, `CHOCADEIRAS/${id}/status`)));
      await assertSucceeds(get(ref(database, `CHOCADEIRAS/${id}/ciclos/ativo`)));
      await assertSucceeds(get(ref(database, `CHOCADEIRAS/${id}/historico`)));
      await assertFails(get(ref(database, `CHOCADEIRAS/${id}`)));
    }
  });

  it('keeps CHOC-002 compatible with absent optional config, cycle and history nodes', async () => {
    const database = bancoAutenticado('CHOC-002');

    const config = await assertSucceeds(
      get(ref(database, 'CHOCADEIRAS/CHOC-002/config'))
    );

    const cycle = await assertSucceeds(
      get(ref(database, 'CHOCADEIRAS/CHOC-002/ciclos/ativo'))
    );

    const history = await assertSucceeds(
      get(ref(database, 'CHOCADEIRAS/CHOC-002/historico'))
    );

    expect(config.val()).toBeNull();
    expect(cycle.val()).toBeNull();
    expect(history.val()).toBeNull();
  });

  it('denies cross-equipment reads for every pair of test identities', async () => {
    for (const id of idsTeste) {
      const database = bancoAutenticado(id);

      for (const outroId of idsTeste.filter((candidate) => candidate !== id)) {
        await assertFails(get(ref(database, `CHOCADEIRAS/${outroId}/sensores`)));
        await assertFails(get(ref(database, `CHOCADEIRAS/${outroId}/status`)));
        await assertFails(get(ref(database, `CHOCADEIRAS/${outroId}/config`)));
      }
    }

    const mismatchedIdentity = bancoAutenticado(
      'CHOC-001',
      { chocadeiraId: 'CHOC-002' }
    );

    await assertFails(
      get(ref(mismatchedIdentity, 'CHOCADEIRAS/CHOC-001/sensores'))
    );

    await assertFails(
      get(ref(testEnv.unauthenticatedContext().database(), 'CHOCADEIRAS/CHOC-001/sensores'))
    );
  });

  it('allows an owner to update their config/cycle and append history, but not another owner data', async () => {
    const database = bancoAutenticado('CHOC-001');

    await assertSucceeds(
      update(ref(database, 'CHOCADEIRAS/CHOC-001/config'), { temp_alvo: 37.7 })
    );

    await assertSucceeds(
      update(ref(database, 'CHOCADEIRAS/CHOC-001/ciclos/ativo'), { fase: 'incubacao' })
    );

    await assertSucceeds(
      set(ref(database, 'CHOCADEIRAS/CHOC-001/historico/test-cycle'), {
        dataInicio: '2026-01-01T00:00:00.000Z',
        dataFim: '2026-01-22T00:00:00.000Z',
        status: 'Concluído',
        ovosIniciais: 12,
        taxaEclosao: '75.0%',
      })
    );

    await assertFails(
      update(ref(database, 'CHOCADEIRAS/CHOC-002/config'), { temp_alvo: 37 })
    );

    await assertFails(
      update(ref(database, 'CHOCADEIRAS/ID_DA_CHOCADEIRA/ciclos/ativo'), {
        fase: 'eclosao',
      })
    );
  });

  it('rejects owner writes with invalid shapes or unsafe setpoints', async () => {
    const database = bancoAutenticado('CHOC-001');
    const base = 'CHOCADEIRAS/CHOC-001';

    await assertFails(update(ref(database, `${base}/config`), { temp_alvo: 45 }));
    await assertFails(update(ref(database, `${base}/config`), { temp_max: '37.5' }));
    await assertFails(update(ref(database, `${base}/config`), { campo_desconhecido: 1 }));
    await assertFails(update(ref(database, `${base}/config`), { fase_atual: 'qualquer' }));

    await assertFails(update(ref(database, `${base}/ciclos/ativo`), { especie: 'dinossauro' }));
    await assertFails(update(ref(database, `${base}/ciclos/ativo`), { data_inicio: 'ontem' }));
    await assertFails(update(ref(database, `${base}/ciclos/ativo`), { lixo: { a: 1 } }));
    await assertFails(set(ref(database, `${base}/ciclos/ativo`), { especie: 'galinha' }));

    await assertFails(set(ref(database, `${base}/historico/sem-campos`), { ovosIniciais: 1 }));
    await assertFails(set(ref(database, `${base}/historico/aninhado`), {
      dataInicio: '2026-01-01T00:00:00.000Z',
      dataFim: '2026-01-22T00:00:00.000Z',
      status: 'Concluído',
      blob: { grande: 'x' },
    }));
    await assertFails(set(ref(database, `${base}/historico/texto-longo`), {
      dataInicio: '2026-01-01T00:00:00.000Z',
      dataFim: '2026-01-22T00:00:00.000Z',
      status: 'x'.repeat(201),
    }));
  });

  it('accepts the exact payloads written by the app for a full cycle', async () => {
    const database = bancoAutenticado('CHOC-001');
    const base = 'CHOCADEIRAS/CHOC-001';
    const { CicloAtivo } = await import('../src/models/CicloModel.js');
    const ciclo = JSON.parse(JSON.stringify(new CicloAtivo({ quantidadeOvos: 20, especie: 'pato', pesoInicialBandeja: 1500 })));

    await assertSucceeds(set(ref(database, `${base}/ciclos/ativo`), ciclo));
    await assertSucceeds(update(ref(database, `${base}/config`), {
      temp_min: 37.4, temp_max: 37.6, umid_min: 60, umid_max: 65,
      viragem_automatica: true, temp_alvo: 37.5, umid_alvo: 63, viragemAtiva: true, fase_atual: 'incubacao',
    }));
    await assertSucceeds(update(ref(database, `${base}/ciclos/ativo`), {
      faseAtual: 'eclosao', fase: 'eclosao', viragemAtiva: false,
      setpointsAtuais: { temperaturaAlvo: 37, umidadeAlvo: 75, viragemAtiva: false },
      'notificacoes/ovoscopiaDia7': true,
      pesoTransferenciaBandeja: 1320,
      data_inicio: new Date().toISOString(),
    }));
    await assertSucceeds(set(ref(database, `${base}/historico/${ciclo.id}`), {
      especie: 'Pato', especieId: 'pato', dataInicio: ciclo.data_inicio, dataFim: new Date().toISOString(),
      data_inicio: '01/01/2026', data_fim: '29/01/2026', diasTotais: 28, diasConcluidos: 28,
      ovosIniciais: 20, ovosEclodidos: 15, taxaEclosao: '75.0%', status: 'Concluído',
      quantidade_ovos: 20, ovos_eclodidos: 15, taxa_sucesso: '75.0%', especieNome: 'Pato',
      faseFinal: 'eclosao', pesoInicialBandeja: 1500, pesoTransferenciaBandeja: 1320,
    }));
    await assertSucceeds(remove(ref(database, `${base}/ciclos/ativo`)));
  });

  it('denies browser writes to sensor/status data and access credentials for all test IDs', async () => {
    for (const id of idsTeste) {
      const database = bancoAutenticado(id);

      await assertFails(
        update(ref(database, `CHOCADEIRAS/${id}/sensores`), { temperatura: 40 })
      );

      await assertFails(
        update(ref(database, `CHOCADEIRAS/${id}/status`), { conectado: false })
      );

      await assertFails(get(ref(database, `ACCESS_CREDENTIALS/${id}`)));

      await assertFails(
        set(ref(database, `ACCESS_CREDENTIALS/${id}/pinHash`), 'plain-text')
      );

      await assertFails(
        set(ref(database, `ACCESS_CREDENTIALS/${id}/activationTokenHash`), 'activation-hash')
      );
    }

    const database = bancoAutenticado('CHOC-001');

    await assertFails(
      set(ref(database, 'AUTH_LOGIN_LIMITS/test'), { attempts: 0 })
    );

    await assertFails(get(ref(database, 'AUTH_ACTIVATION_LIMITS')));

    await assertFails(
      set(ref(database, 'AUTH_ACTIVATION_LIMITS/test'), { attempts: 0 })
    );
  });

  it('revokes access when an individual test credential is disabled', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await update(
        ref(context.database(), 'ACCESS_CREDENTIALS/CHOC-002'),
        { active: false }
      );
    });

    const database = bancoAutenticado('CHOC-002');

    await assertFails(
      get(ref(database, 'CHOCADEIRAS/CHOC-002/sensores'))
    );

    await assertFails(
      update(ref(database, 'CHOCADEIRAS/CHOC-002/config'), {
        temp_alvo: 37.7,
      })
    );
  });

  it('revokes an old session immediately after credential version changes', async () => {
    const id = 'CHOC-001';

    // Sessão antiga autenticada com a versão 1.
    const sessaoAntiga = bancoAutenticado(id);

    await assertSucceeds(
      get(ref(sessaoAntiga, `CHOCADEIRAS/${id}/sensores`))
    );

    // Simula a troca do PIN e o incremento da versão.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await update(
        ref(context.database(), `ACCESS_CREDENTIALS/${id}`),
        { credentialVersion: 2 }
      );
    });

    // A sessão antiga deve perder leitura e escrita.
    await assertFails(
      get(ref(sessaoAntiga, `CHOCADEIRAS/${id}/sensores`))
    );

    await assertFails(
      update(ref(sessaoAntiga, `CHOCADEIRAS/${id}/config`), {
        temp_alvo: 37.7,
      })
    );

    // Uma sessão nova, com a versão 2, deve conseguir acessar.
    const sessaoNova = bancoAutenticado(id, {
      chocadeiraId: id,
      credentialVersion: 2,
    });

    await assertSucceeds(
      get(ref(sessaoNova, `CHOCADEIRAS/${id}/sensores`))
    );
  });
});
