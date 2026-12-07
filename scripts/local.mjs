// Roda o Hotel Task no seu computador, com banco Postgres de verdade (sem Netlify, sem conta).
// Uso: npm run local   e abra http://localhost:8888
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { startPg } from './pg.mjs';
import { makeRepo } from '../netlify/lib/repo.js';
import { handle } from '../netlify/lib/handlers.js';
import { planosJs, ARQUIVOS_SITE } from '../build.mjs';

const PORT = +process.env.PORT || 8888;
const db = await startPg({ port: +process.env.PGPORT || 54340, dir: process.env.DB_DIR || '.local-pg' });
const repo = makeRepo(() => db.pool);
// Fotos na memória e pagamento de mentira: aprova na hora, só para testar o fluxo no seu computador.
const arquivos = new Map();
const fotos = { async put(k, b, t) { arquivos.set(k, { bytes: b, type: t }); }, async get(k) { return arquivos.get(k) || null; } };
const mp = {
  async createPreference({ valor, pedido, site }) {
    const o = await repo.getOrder(pedido);
    await repo.recordPayment({ mpId: 'local-' + pedido, orderId: pedido, hotelId: o.hotel_id, amount: valor, status: 'approved', raw: { local: true }, now: Date.now() });
    return `${site}/?pagamento=ok`;
  },
};
// E-mail no computador: em vez de enviar, escreve o link aqui no terminal.
const email = { async enviar({ para, assunto, texto }) { console.log(`\n--- E-MAIL para ${para}: ${assunto}\n${texto}\n---\n`); } };
const deps = { repo, fotos, mp, email, now: () => Date.now(), env: (k) => (k === 'MP_ACCESS_TOKEN' ? 'local' : ''), siteUrl: () => `http://localhost:${PORT}`,
  secret: () => 'segredo-local-apenas-para-testes-32chars!', secure: () => false };
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const PUBLICOS = ARQUIVOS_SITE;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) {
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
      const r = await handle(new Request(url, { method: req.method, headers: req.headers, body }), deps);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (url.pathname === '/js/planos.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' }); return res.end(planosJs()); }
    if (url.pathname === '/sw.js') { // em desenvolvimento o service worker não guarda nada
      res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' });
      return res.end((await readFile(join(process.cwd(), 'sw.js'), 'utf8')).replace('__VERSAO__', 'dev').replace('__ARQUIVOS__', '[]'));
    }
    const rel = url.pathname === '/' ? 'index.html' : normalize(url.pathname).replace(/^(\.\.[/\\])+/, '').slice(1);
    if (!(PUBLICOS.includes(rel) || /^(js|css|icons)\/[\w.-]+$/.test(rel))) { res.writeHead(404); return res.end('não encontrado'); }
    res.writeHead(200, { 'content-type': TIPOS[extname(rel)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(await readFile(join(process.cwd(), rel)));
  } catch (e) { console.error(e); res.writeHead(500); res.end('erro'); }
});
server.listen(PORT, () => console.log(`Hotel Task em http://localhost:${PORT}`));
process.on('SIGINT', async () => { server.close(); await db.stop(); process.exit(0); });
