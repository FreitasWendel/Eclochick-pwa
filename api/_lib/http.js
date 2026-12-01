import { getAllowedOrigins } from './firebaseAdmin.js';

export function responderCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!getAllowedOrigins().includes(origin)) return false;

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

export function obterIp(req) {
  const encaminhados = req.headers['x-forwarded-for'];
  if (typeof encaminhados !== 'string') return '';
  return encaminhados.split(',').map((item) => item.trim()).filter(Boolean).pop() || 'unknown';
}

export function obterBodyJson(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}
