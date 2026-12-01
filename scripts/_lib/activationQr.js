import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { BarcodeFormat, QRCodeWriter } from '@zxing/library';

function lockLocalPath(targetPath, isDirectory) {
  if (process.platform === 'win32') {
    const account = execFileSync('whoami.exe', { encoding: 'utf8' }).trim();
    const flags = isDirectory ? '(OI)(CI)F' : 'F';
    execFileSync('icacls.exe', [
      targetPath,
      '/inheritance:r',
      '/grant:r',
      `${account}:${flags}`,
      '/C',
    ], { stdio: 'ignore' });
    return;
  }
  chmodSync(targetPath, isDirectory ? 0o700 : 0o600);
}

export function writeActivationQr(id, url) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) {
    throw new Error('ID inválido para gerar o QR de ativação.');
  }

  const matrix = new QRCodeWriter().encode(
    url.toString(),
    BarcodeFormat.QR_CODE,
    0,
    0,
    new Map()
  );
  const quietZone = 4;
  const size = matrix.getWidth() + quietZone * 2;
  let pathData = '';
  for (let y = 0; y < matrix.getHeight(); y += 1) {
    for (let x = 0; x < matrix.getWidth(); x += 1) {
      if (matrix.get(x, y)) pathData += `M${x + quietZone} ${y + quietZone}h1v1h-1z`;
    }
  }
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`,
    `<rect width="${size}" height="${size}" fill="#fff"/>`,
    `<path d="${pathData}" fill="#000"/>`,
    '</svg>',
  ].join('');

  const outputDirectory = path.resolve('.local', 'activation-qr');
  mkdirSync(outputDirectory, { recursive: true });
  lockLocalPath(outputDirectory, true);
  const outputPath = path.join(outputDirectory, `activation-${id}.svg`);
  writeFileSync(outputPath, svg, { mode: 0o600 });
  lockLocalPath(outputPath, false);
  return outputPath;
}
