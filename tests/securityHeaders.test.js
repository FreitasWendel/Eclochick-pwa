import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const globais = Object.fromEntries(
  vercel.headers.find((regra) => regra.source === '/(.*)').headers.map(({ key, value }) => [key, value])
);

describe('cabeçalhos de segurança da Vercel', () => {
  it('impede o site de ser carregado em iframe', () => {
    expect(globais['X-Frame-Options']).toBe('DENY');
    expect(globais['Content-Security-Policy']).toContain("frame-ancestors 'none'");
  });

  it('não libera scripts inline genéricos nem eval', () => {
    const scriptSrc = globais['Content-Security-Policy']
      .split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src'));
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
  });

  it('autoriza pelo hash cada script inline do index.html', () => {
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
    expect(inline.length).toBeGreaterThan(0);
    for (const [, conteudo] of inline) {
      const hash = createHash('sha256').update(conteudo).digest('base64');
      expect(globais['Content-Security-Policy']).toContain(`'sha256-${hash}'`);
    }
  });
});
