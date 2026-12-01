import { getAdminAuth, getAdminDatabase } from '../api/_lib/firebaseAdmin.js';
import { criarHashPin } from '../api/_lib/pin.js';
import process from 'node:process';

function lerEntradaOculta(mensagem) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Execute o provisionamento em um terminal interativo.');
  }

  return new Promise((resolve, reject) => {
    let entrada = '';
    process.stdout.write(mensagem);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    const finalizar = (erro) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', receber);
      process.stdout.write('\n');
      if (erro) reject(erro);
      else resolve(entrada);
    };

    const receber = (chunk) => {
      for (const caractere of chunk) {
        if (caractere === '\u0003') return finalizar(new Error('Provisionamento cancelado.'));
        if (caractere === '\r' || caractere === '\n') return finalizar();
        if (caractere === '\u007f' || caractere === '\b') {
          entrada = entrada.slice(0, -1);
          continue;
        }
        if (/^\d$/.test(caractere) && entrada.length < 12) entrada += caractere;
      }
    };

    process.stdin.on('data', receber);
  });
}

async function provisionar() {
  const [id, ...opcoes] = process.argv.slice(2);
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) {
    throw new Error('Uso: npm run provision:chocadeira -- <ID> [--rotate|--disable]');
  }
  if (opcoes.some((opcao) => !['--rotate', '--disable'].includes(opcao)) || opcoes.length > 1) {
    throw new Error('Use apenas uma opção: --rotate para trocar o PIN ou --disable para desativar.');
  }
  const rotacionar = opcoes.includes('--rotate');
  const desativar = opcoes.includes('--disable');
  const database = getAdminDatabase();
  const equipamento = await database.ref(`CHOCADEIRAS/${id}`).get();
  if (!equipamento.exists()) throw new Error(`O equipamento ${id} precisa existir antes do provisionamento.`);

  const refCredencial = database.ref(`ACCESS_CREDENTIALS/${id}`);
  const anterior = await refCredencial.get();
  if (desativar) {
    if (!anterior.exists()) throw new Error(`Não há credencial provisionada para ${id}.`);
    const desativacao = await refCredencial.transaction((atual) => {
      if (!atual) return;
      const versaoAtual = Number.isSafeInteger(atual.credentialVersion)
        && atual.credentialVersion >= 0
        ? atual.credentialVersion
        : 0;
      return {
        ...atual,
        active: false,
        credentialVersion: versaoAtual + 1,
        updatedAt: new Date().toISOString(),
      };
    }, undefined, false);
    if (!desativacao.committed) throw new Error('A credencial mudou durante a desativação; tente novamente.');
    try {
      await getAdminAuth().revokeRefreshTokens(id);
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
    }
    process.stdout.write(`Credencial desativada e sessões revogadas para ${id}.\n`);
    return;
  }

  if (anterior.exists() && !rotacionar) {
    throw new Error('Já existe uma credencial. Use --rotate para substituí-la explicitamente.');
  }

  const pin = await lerEntradaOculta('Novo PIN (8 a 12 dígitos, entrada oculta): ');
  const confirmacao = await lerEntradaOculta('Confirme o PIN: ');
  if (pin !== confirmacao) throw new Error('Os PINs não conferem.');

  const hash = await criarHashPin(pin);
  const provisionamento = await refCredencial.transaction((atual) => {
    if (rotacionar ? !atual : Boolean(atual)) return;
    const versaoAtual = Number.isSafeInteger(atual?.credentialVersion)
      && atual.credentialVersion >= 0
      ? atual.credentialVersion
      : 0;
    return {
      ...hash,
      active: true,
      credentialVersion: versaoAtual + 1,
      updatedAt: new Date().toISOString(),
    };
  }, undefined, false);
  if (!provisionamento.committed) {
    throw new Error('A credencial mudou durante o provisionamento; verifique o estado e tente novamente.');
  }
  if (anterior.exists()) {
    try {
      await getAdminAuth().revokeRefreshTokens(id);
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
    }
  }
  process.stdout.write(`Credencial provisionada para ${id}.\n`);
}

provisionar().catch((error) => {
  console.error(`Falha no provisionamento: ${error.message}`);
  process.exitCode = 1;
});
