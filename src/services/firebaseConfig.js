export function requireFirebaseEmulatorInDevelopment(isDevelopment, emulatorEnabled) {
  if (isDevelopment && !emulatorEnabled) {
    throw new Error(
      'O Firebase Emulator é obrigatório no desenvolvimento. Defina VITE_FIREBASE_USE_EMULATOR=true.'
    );
  }
}
