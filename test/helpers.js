import { startPg } from '../scripts/pg.mjs';
import { makeRepo } from '../netlify/lib/repo.js';
import { handle } from '../netlify/lib/handlers.js';
import { createHmac } from 'node:crypto';

// Documento inteiro como lista de mudanças (primeira carga ou testes).
export const mud = (doc, desde = -1) => ({ desde, mudancas: doc, seq: doc.seq });

export const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres!!';
export const WEBHOOK_SECRET = 'segredo-do-webhook-de-teste';

export async function ambiente(port) {
  const db = await startPg({ port });
  const relogio = { t: Date.now() };
  // Mercado Pago e armazenamento de fotos de mentira, só para os testes.
  const mp = { pagamentos: new Map(), preferencias: [],
    async createPreference(p) { mp.preferencias.push(p); return 'https://mp.test/pagar/' + p.pedido; },
    async getPayment(id) { const p = mp.pagamentos.get(String(id)); if (!p) throw new Error('não existe'); return p; } };
  const arquivos = new Map();
  const fotos = { async put(k, b, t) { arquivos.set(k, { bytes: b, type: t }); }, async get(k) { return arquivos.get(k) || null; } };
  const env = { MP_ACCESS_TOKEN: 'token-de-teste', MP_WEBHOOK_SECRET: WEBHOOK_SECRET };
  // E-mail de mentira: guarda o que seria enviado. `falhar` simula o Brevo fora do ar.
  const email = { enviadas: [], falhar: false, async enviar(m) { if (email.falhar) throw new Error('brevo fora'); email.enviadas.push(m); } };
  const deps = { repo: makeRepo(() => db.pool), now: () => relogio.t, secret: () => SECRET, secure: () => false, mp, email, fotos, env: (k) => env[k] || '', siteUrl: () => 'http://site.test' };
  let ipN = 0;
  // Cada "aparelho" tem o próprio cookie e IP.
  const aparelho = (ip = `10.0.0.${++ipN}`) => {
    let cookie = '';
    const chamar = async (method, path, body) => {
      const headers = { 'content-type': 'application/json', 'x-nf-client-connection-ip': ip };
      if (cookie) headers.cookie = cookie;
      const res = await handle(new Request('http://site.test' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
      return { status: res.status, body: await res.json() };
    };
    return { get: (p) => chamar('GET', p), post: (p, b) => chamar('POST', p, b ?? {}), temCookie: () => !!cookie, cookie: () => cookie, ip };
  };
  // Aviso do Mercado Pago com assinatura válida.
  const aviso = async (dataId, { assinar = true, requestId = 'req-' + dataId } = {}) => {
    const ts = String(Date.now());
    const v1 = createHmac('sha256', WEBHOOK_SECRET).update(`id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${ts};`).digest('hex');
    const headers = { 'x-request-id': requestId, ...(assinar ? { 'x-signature': `ts=${ts},v1=${v1}` } : {}) };
    const res = await handle(new Request(`http://site.test/api/mp-webhook?data.id=${dataId}&type=payment`, { method: 'POST', headers, body: '{}' }), deps);
    return { status: res.status, body: await res.json() };
  };
  // Último link enviado para o endereço (tipo: 'confirmar' ou 'redefinir').
  const token = (para, tipo = 'confirmar') => {
    const m = [...email.enviadas].reverse().find((x) => x.para === para && x.link.includes(`?${tipo}=`));
    return m ? m.link.split(`?${tipo}=`)[1] : null;
  };
  return { db, deps, relogio, aparelho, mp, email, token, arquivos, aviso, stop: db.stop };
}

// Cria o hotel e, por padrão, já confirma o e-mail (o teste de 14 dias só começa na confirmação).
export async function criarHotel(amb, nome = 'Hotel Teste', email = 'gerente@teste.com', { confirmar = true } = {}) {
  const ap = amb.aparelho();
  const r = await ap.post('/api/hotel', { hotel: nome, nome: 'Gerente Um', email, senha: 'senha-forte-1', aceite: true });
  if (r.status !== 201) throw new Error('registro falhou ' + JSON.stringify(r));
  if (!confirmar) return { ap, ...r.body };
  const c = await ap.post('/api/confirmar', { token: amb.token(email.trim().toLowerCase()) });
  if (c.status !== 200) throw new Error('confirmação falhou ' + JSON.stringify(c));
  const me = await ap.get('/api/me');
  return { ap, ...me.body };
}

// Gerente cadastra a pessoa no documento, cria o acesso e a pessoa aceita o código.
export async function criarPessoa(amb, gerente, { id, nome, papel, login, senha = 'senha-forte-2' }) {
  const g = await gerente.ap.get('/api/db');
  const doc = g.body.db;
  doc.pessoas.push({ id, nome, papel, titulo: papel, dias: [1, 2, 3, 4, 5], ini: '08:00', fim: '17:00', cr: 2, u: Date.now() });
  await gerente.ap.post('/api/sync', mud(doc));
  const a = await gerente.ap.post('/api/acessos', { person_id: id, login });
  if (a.status !== 201) throw new Error('acesso falhou ' + JSON.stringify(a));
  const ap = amb.aparelho();
  const r = await ap.post('/api/aceitar-acesso', { codigo: a.body.codigo, senha });
  if (r.status !== 200) throw new Error('aceite falhou ' + JSON.stringify(r));
  return { ap, ...r.body, senha };
}
