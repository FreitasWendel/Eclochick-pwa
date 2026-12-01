import { get, ref, update } from '@firebase/database';
import { db } from './firebase';
import { caminhoChocadeira } from './ChocadeiraService';
import {
  obterLimitesOperacionaisLeitura,
  validarLeituraSensor,
} from '../utils/validacaoLeitura.js';

export async function enviarLeituraSimulada(chocadeiraId, leitura) {
  const cicloSnapshot = await get(ref(db, caminhoChocadeira(chocadeiraId, 'ciclos/ativo')));
  const limites = obterLimitesOperacionaisLeitura(cicloSnapshot.val());
  const erros = validarLeituraSensor(leitura, limites);
  if (erros.length) throw new Error(erros.join(' '));

  await update(ref(db, caminhoChocadeira(chocadeiraId, 'sensores')), {
    temperatura: leitura.temperatura,
    umidade: leitura.umidade,
  });
}
