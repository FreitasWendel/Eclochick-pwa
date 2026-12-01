import { createInterface } from 'node:readline/promises';
import process from 'node:process';
import { deleteApp } from 'firebase-admin/app';
import { getAdminApp, getAdminDatabase } from '../api/_lib/firebaseAdmin.js';
import { provisionActivationCode } from '../api/_lib/activation.js';
import { criarUrlAtivacao } from './_lib/activationUrl.js';
import { writeActivationQr } from './_lib/activationQr.js';

function validarConfiguracao(id) {
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) {
    throw new Error('Uso: npm run provision:activation -- <ID_DA_CHOCADEIRA>');
  }
  if (process.env.FIREBASE_DATABASE_EMULATOR_HOST) {
    throw new Error('Este provisionador requer produção explícita e recusa conexão com emulador.');
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId || projectId.startsWith('demo-')) {
    throw new Error('Defina FIREBASE_PROJECT_ID para o projeto de produção autorizado.');
  }

  const databaseUrl = new URL(process.env.FIREBASE_DATABASE_URL || '');
  const host = databaseUrl.hostname.toLowerCase();
  const hostMatchesProject = host === `${projectId}.firebaseio.com`
    || host === `${projectId}-default-rtdb.firebaseio.com`
    || (host.startsWith(`${projectId}-default-rtdb.`) && host.endsWith('.firebasedatabase.app'));
  if (
    databaseUrl.protocol !== 'https:'
    || !hostMatchesProject
    || databaseUrl.username
    || databaseUrl.password
    || databaseUrl.search
    || databaseUrl.hash
  ) {
    throw new Error('FIREBASE_DATABASE_URL não corresponde ao projeto HTTPS configurado.');
  }

  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
    ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
    : null;
  const credentialProjectId = serviceAccount?.project_id
    || process.env.GOOGLE_CLOUD_PROJECT
    || process.env.GCLOUD_PROJECT;
  if (credentialProjectId !== projectId) {
    throw new Error('O projeto das credenciais Admin não corresponde a FIREBASE_PROJECT_ID.');
  }

  const baseUrl = new URL(process.env.ACTIVATION_BASE_URL || '');
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim());
  if (
    baseUrl.protocol !== 'https:'
    || baseUrl.pathname !== '/activate'
    || baseUrl.search
    || baseUrl.hash
    || !allowedOrigins.includes(baseUrl.origin)
  ) {
    throw new Error('ACTIVATION_BASE_URL precisa ser /activate em HTTPS e sua origem deve estar em ALLOWED_ORIGINS.');
  }

  return { projectId, databaseUrl: databaseUrl.toString(), baseUrl };
}

async function confirmarProvisionamento(id, projectId) {
  if (!process.stdin.isTTY) {
    throw new Error('Execute o provisionamento em um terminal interativo.');
  }
  const interfaceLeitura = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const fraseEsperada = `PROVISIONAR ${id} EM ${projectId}`;
    const resposta = await interfaceLeitura.question(
      `Confirme digitando "${fraseEsperada}": `
    );
    if (resposta !== fraseEsperada) throw new Error('Confirmação não corresponde; provisionamento cancelado.');
  } finally {
    interfaceLeitura.close();
  }
}

async function main() {
  const [id, ...args] = process.argv.slice(2);
  if (args.length > 0) throw new Error('Não são aceitas opções adicionais de provisionamento.');

  const { projectId, databaseUrl, baseUrl } = validarConfiguracao(id);
  await confirmarProvisionamento(id, projectId);

  const app = getAdminApp({ databaseURL: databaseUrl });
  try {
    const database = getAdminDatabase({ databaseURL: databaseUrl });
    const { token, expiresAt } = await provisionActivationCode(database, { id });
    const activationUrl = criarUrlAtivacao(baseUrl, token);
    const outputPath = writeActivationQr(id, activationUrl);

    console.log(`QR de ativação gerado para ${id} no projeto ${projectId}.`);
    console.log(`Arquivo protegido: ${outputPath}`);
    console.log(`Expira em: ${new Date(expiresAt).toISOString()}`);
    console.log('O token bruto não foi impresso; transfira o QR por canal privado.');
  } finally {
    await deleteApp(app);
  }
}

main().catch((error) => {
  console.error(`Falha no provisionamento: ${error.message}`);
  process.exitCode = 1;
});
