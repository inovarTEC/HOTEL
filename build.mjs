// Gera public/: só os arquivos do site (o servidor e os testes ficam de fora).
import { rmSync, mkdirSync, cpSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PLANOS } from './config/planos.js';

export const ARQUIVOS_SITE = ['index.html', 'manifest.json', 'termos.html', 'privacidade.html'];
export const PROGRAMAS = ['qrcode.js', 'merge.js', 'auth.js', 'dados.js', 'regras.js', 'app.js'];
export const planosJs = () => `const PLANOS_CFG=${JSON.stringify(PLANOS)};\n`;

if (process.argv[1] && process.argv[1].endsWith('build.mjs')) {
  rmSync('public', { recursive: true, force: true });
  mkdirSync('public/js', { recursive: true });
  ARQUIVOS_SITE.forEach((f) => cpSync(f, `public/${f}`));
  cpSync('css', 'public/css', { recursive: true });
  cpSync('icons', 'public/icons', { recursive: true });
  PROGRAMAS.forEach((f) => cpSync(`js/${f}`, `public/js/${f}`));
  writeFileSync('public/js/planos.js', planosJs());

  // O service worker guarda estes arquivos; a versão muda quando qualquer um muda.
  const lista = ['/', ...ARQUIVOS_SITE.filter((f) => f !== 'manifest.json').map((f) => '/' + f), '/manifest.json', '/css/style.css', '/js/planos.js', ...PROGRAMAS.map((f) => '/js/' + f),
    ...readdirSync('icons').map((f) => '/icons/' + f)];
  const hash = createHash('sha256');
  lista.filter((u) => u !== '/').forEach((u) => hash.update(readFileSync('public' + u)));
  writeFileSync('public/sw.js', readFileSync('sw.js', 'utf8').replace('__VERSAO__', 'hoteltask-' + hash.digest('hex').slice(0, 12)).replace('__ARQUIVOS__', JSON.stringify(lista)));

  const csp = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "worker-src 'self'", "manifest-src 'self'"].join('; ');
  writeFileSync('public/_headers', `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
/*.html
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/js/*
  Cache-Control: no-cache
/css/*
  Cache-Control: no-cache
/icons/*
  Cache-Control: public, max-age=86400
`);
  console.log('public/ gerado');
}
