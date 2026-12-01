import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import process from 'node:process';

function firebaseCredential() {
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  return serviceAccount ? cert(JSON.parse(serviceAccount)) : applicationDefault();
}

export function getAdminApp({ name = '[DEFAULT]', databaseURL = process.env.FIREBASE_DATABASE_URL } = {}) {
  if (!databaseURL) throw new Error('FIREBASE_DATABASE_URL não configurada.');

  const existing = getApps().find((app) => app.name === name);
  if (existing) return existing;

  const options = {
    credential: firebaseCredential(),
    databaseURL,
  };
  return name === '[DEFAULT]' ? initializeApp(options) : initializeApp(options, name);
}

export function getAdminDatabase(options) {
  return getDatabase(getAdminApp(options));
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getAllowedOrigins() {
  return (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
