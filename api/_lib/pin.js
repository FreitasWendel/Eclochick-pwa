import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };
export const PIN_PATTERN = /^\d{8,12}$/;

export async function criarHashPin(pin) {
  if (!PIN_PATTERN.test(String(pin))) {
    throw new Error('O PIN deve conter de 8 a 12 dígitos.');
  }
  const salt = randomBytes(16).toString('hex');
  const derivedKey = await scrypt(pin, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return { salt, pinHash: derivedKey.toString('hex') };
}

export async function verificarHashPin(pin, credencial) {
  const saltValido = /^[a-f\d]{32}$/i.test(credencial?.salt || '');
  const hashValido = /^[a-f\d]{128}$/i.test(credencial?.pinHash || '');
  const salt = saltValido ? credencial.salt : '0'.repeat(32);
  const esperado = Buffer.from(hashValido ? credencial.pinHash : '0'.repeat(128), 'hex');
  const recebido = await scrypt(String(pin), salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return saltValido && hashValido && timingSafeEqual(esperado, recebido);
}
