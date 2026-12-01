// src/services/firebase.js
import { initializeApp } from "@firebase/app";
import { connectAuthEmulator, getAuth } from "@firebase/auth";
import { connectDatabaseEmulator, getDatabase } from "@firebase/database";
import { requireFirebaseEmulatorInDevelopment } from "./firebaseConfig";

const productionFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const emulatorEnabled = import.meta.env.VITE_FIREBASE_USE_EMULATOR === 'true';
requireFirebaseEmulatorInDevelopment(import.meta.env.DEV, emulatorEnabled);
const emulatorProjectId = import.meta.env.VITE_FIREBASE_EMULATOR_PROJECT_ID
  || 'demo-eclochick-security-pwa';
const emulatorDatabaseUrl = import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_URL;
const firebaseConfig = emulatorEnabled
  ? {
    apiKey: 'demo-api-key',
    authDomain: `${emulatorProjectId}.firebaseapp.com`,
    databaseURL: emulatorDatabaseUrl || `http://127.0.0.1:9100?ns=${emulatorProjectId}`,
    projectId: emulatorProjectId,
    appId: '1:1234567890:web:emulator',
  }
  : productionFirebaseConfig;

// Inicializa o Firebase
const app = initializeApp(firebaseConfig);

export const db = getDatabase(app);
export const auth = getAuth(app);

const databaseEmulatorHost = import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST;
if (emulatorEnabled && databaseEmulatorHost && !emulatorDatabaseUrl) {
  const [host, port] = databaseEmulatorHost.split(':');
  connectDatabaseEmulator(db, host, Number(port) || 9000);
}

const authEmulatorHost = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST;
if (emulatorEnabled && authEmulatorHost) {
  const emulatorUrl = authEmulatorHost.startsWith('http')
    ? authEmulatorHost
    : `http://${authEmulatorHost}`;
  connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
}
