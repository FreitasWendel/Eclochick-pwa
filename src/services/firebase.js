// src/services/firebase.js
import { initializeApp } from "@firebase/app";
import { connectAuthEmulator, getAuth } from "@firebase/auth";
import { connectDatabaseEmulator, getDatabase } from "@firebase/database";
import { requireFirebaseEmulatorInDevelopment } from "./firebaseConfig";

const productionFirebaseConfig = {
  apiKey: "AIzaSyBrX3BQ1PZ1DQ8YwrTEfq-x1jGZeSC_Bh0",
  authDomain: "projeto-senai-3d6bb.firebaseapp.com",
  databaseURL: "https://projeto-senai-3d6bb-default-rtdb.firebaseio.com",
  projectId: "projeto-senai-3d6bb",
  storageBucket: "projeto-senai-3d6bb.firebasestorage.app",
  messagingSenderId: "1086228142420",
  appId: "1:1086228142420:web:a826429f6024b430e5d0c1"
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