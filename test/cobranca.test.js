import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ambiente, criarHotel, criarPessoa, mud } from './helpers.js';
import { addMonths, statusDe, planoDe } from '../netlify/lib/plans.js';
import { PLANOS } from '../config/planos.js';

let amb;
before(async () => { amb = await ambiente(54332); });
after(async () => { await amb.stop(); });

const pagar = async (g, tier, period, { id = String(Math.floor(Math.random() * 1e9)), status = 'approved', valor } = {}) => {
  const c = await g.ap.post('/api/checkout', { tier, period });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const pedido = amb.mp.preferencias.at(-1).pedido;
  amb.mp.pagamentos.set(id, { id, status, currency_id: 'BRL', transaction_amount: valor ?? c.body.amount, external_reference: 'order:' + pedido });
  return { id, pedido, valor: c.body.amount };
};

test('plano: datas, carência e fim do teste', () => {
  const dia = 864e5, agora = Date.UTC(2026, 11, 6);
  assert.equal(addMonths(Date.UTC(2026, 0, 31), 1).toISOString().slice(0, 10), '2026-02-28');
  assert.equal(statusDe({ trial_end: new Date(agora + dia) }, agora), 'teste');
  assert.equal(statusDe({ trial_end: new Date(agora - dia) }, agora), 'vencida');
  assert.equal(statusDe({ period_end: new Date(agora + dia), trial_end: new Date(agora - dia) }, agora), 'ativa');
  assert.equal(statusDe({ period_end: new Date(agora - dia) }, agora), 'carencia');
  assert.equal(statusDe({ period_end: new Date(agora - 8 * dia) }, agora), 'vencida');
  assert.equal(planoDe({ trial_end: new Date(agora + 3 * dia) }, agora).nivel, PLANOS.testeNivel);
});

test('cadastro exige aceite dos termos e começa em teste', async () => {
  const ap = amb.aparelho();
  assert.equal((await ap.post('/api/hotel', { hotel: 'Hotel Sem Aceite', nome: 'Ana', email: 'semaceite@t.com', senha: '12345678' })).status, 400);
  const g = await criarHotel(amb, 'Hotel Teste Plano', 'plano@teste.com');
  const me = (await g.ap.get('/api/me')).body;
  assert.equal(me.plano.status, 'teste');
  assert.equal(me.plano.nivel, PLANOS.testeNivel);
  const t = await amb.db.pool.query("select terms_version, terms_accepted_at from hotels where nome = 'Hotel Teste Plano'");
  assert.ok(t.rows[0].terms_accepted_at && t.rows[0].terms_version);
});

test('checkout: só o gerente, preço do servidor, plano inválido recusado', async () => {
  const g = await criarHotel(amb, 'Hotel Checkout', 'checkout@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@checkout.com' });
  assert.equal((await m.ap.post('/api/checkout', { tier: 'premium', period: 'anual' })).status, 403);
  assert.equal((await g.ap.post('/api/checkout', { tier: 'ouro', period: 'anual' })).status, 400);
  assert.equal((await g.ap.post('/api/checkout', { tier: 'premium', period: 'diario' })).status, 400);
  const c = await g.ap.post('/api/checkout', { tier: 'essencial', period: 'semestral', valor: 1 });
  assert.equal(c.body.amount, PLANOS.niveis.essencial.precos.semestral);
  assert.match(c.body.init_point, /^https:\/\/mp\.test\/pagar\//);
  const pref = amb.mp.preferencias.at(-1);
  assert.equal(pref.valor, 505);
  const o = await amb.db.pool.query('select amount::float8 as amount from orders where id = $1', [pref.pedido]);
  assert.equal(o.rows[0].amount, 505);
});

test('webhook: assinatura inválida é recusada', async () => {
  assert.equal((await amb.aviso('123', { assinar: false })).status, 401);
});

test('webhook: pagamento aprovado libera o plano uma única vez', async () => {
  const g = await criarHotel(amb, 'Hotel Pago', 'pago@teste.com');
  const p = await pagar(g, 'premium', 'anual');
  const r1 = await amb.aviso(p.id);
  assert.equal(r1.body.ok, 'liberado');
  const r2 = await amb.aviso(p.id);
  assert.equal(r2.body.ok, 'nada');
  const me = (await g.ap.get('/api/me')).body.plano;
  assert.equal(me.status, 'ativa');
  assert.equal(me.nivel, 'premium');
  assert.equal(me.periodo, 'anual');
  const h = await amb.db.pool.query("select period_end from hotels where nome = 'Hotel Pago'");
  const meses = (+new Date(h.rows[0].period_end) - amb.relogio.t) / (30.4 * 864e5);
  assert.ok(meses > 11.5 && meses < 12.5);
  const d = (await g.ap.get('/api/db')).body.db;
  assert.equal(d.assinatura[0].plano, 'premium');
  assert.equal(d.assinatura[0].pagamentos.length, 1);
});

test('webhook: valor diferente do pedido ou pedido desconhecido não libera nada', async () => {
  const g = await criarHotel(amb, 'Hotel Fraude', 'fraude@teste.com');
  const p = await pagar(g, 'premium', 'anual', { valor: 1 });
  assert.equal((await amb.aviso(p.id)).body.ok, 'ignorado');
  amb.mp.pagamentos.set('777', { id: '777', status: 'approved', currency_id: 'BRL', transaction_amount: 10, external_reference: 'order:00000000-0000-0000-0000-000000000000' });
  assert.equal((await amb.aviso('777')).body.ok, 'ignorado');
  amb.mp.pagamentos.set('778', { id: '778', status: 'approved', currency_id: 'USD', transaction_amount: 4790, external_reference: 'order:' + p.pedido });
  assert.equal((await amb.aviso('778')).body.ok, 'ignorado');
  assert.equal((await g.ap.get('/api/me')).body.plano.status, 'teste');
});

test('webhook: pagamento pendente não libera e reembolso desfaz', async () => {
  const g = await criarHotel(amb, 'Hotel Estorno', 'estorno@teste.com');
  const p = await pagar(g, 'essencial', 'mensal', { status: 'pending' });
  assert.equal((await amb.aviso(p.id)).body.ok, 'nada');
  assert.equal((await g.ap.get('/api/me')).body.plano.status, 'teste');
  amb.mp.pagamentos.get(p.id).status = 'approved';
  assert.equal((await amb.aviso(p.id)).body.ok, 'liberado');
  assert.equal((await g.ap.get('/api/me')).body.plano.nivel, 'essencial');
  amb.mp.pagamentos.get(p.id).status = 'refunded';
  assert.equal((await amb.aviso(p.id)).body.ok, 'revogado');
  assert.equal((await g.ap.get('/api/me')).body.plano.status, 'teste');
});

test('renovar soma ao tempo que sobra', async () => {
  const g = await criarHotel(amb, 'Hotel Renova', 'renova@teste.com');
  await amb.aviso((await pagar(g, 'essencial', 'semestral')).id);
  const a = (await g.ap.get('/api/me')).body.plano.dias;
  await amb.aviso((await pagar(g, 'essencial', 'semestral')).id);
  const b = (await g.ap.get('/api/me')).body.plano.dias;
  assert.ok(b > a + 170);
});

test('plano vencido bloqueia o envio, mas continua lendo; pagar libera de novo', async () => {
  const g = await criarHotel(amb, 'Hotel Vencido', 'vencido@teste.com');
  await amb.db.pool.query("update hotels set trial_end = now() - interval '1 day' where nome = 'Hotel Vencido'");
  assert.equal((await g.ap.get('/api/db')).status, 200);
  const r = await g.ap.post('/api/sync', { desde: -1, mudancas: { sugestoes: [{ id: 's1', u: 1, cr: 1 }] }, seq: 1 });
  assert.equal(r.status, 402);
  assert.equal(r.body.code, 'plano_vencido');
  await amb.aviso((await pagar(g, 'essencial', 'mensal')).id);
  assert.equal((await g.ap.post('/api/sync', { desde: -1, mudancas: { sugestoes: [{ id: 's1', u: 1, cr: 1 }] }, seq: 1 })).status, 200);
});

test('limites do plano valem no servidor', async () => {
  const g = await criarHotel(amb, 'Hotel Limite', 'limite@teste.com');
  await amb.aviso((await pagar(g, 'essencial', 'mensal')).id);
  const quartos = (n) => Array.from({ length: n }, (_, i) => ({ id: 'q' + i, nome: 'Q' + i, cr: i, u: 1 }));
  assert.equal((await g.ap.post('/api/sync', { desde: -1, mudancas: { quartos: quartos(15) }, seq: 1 })).status, 200);
  const r = await g.ap.post('/api/sync', { desde: -1, mudancas: { quartos: quartos(16) }, seq: 1 });
  assert.equal(r.status, 402);
  assert.equal(r.body.code, 'limite');
  const pessoas = Array.from({ length: 6 }, (_, i) => ({ id: 'x' + i, nome: 'P' + i, papel: 'funcionario', cr: i, u: 1 }));
  assert.equal((await g.ap.post('/api/sync', { desde: -1, mudancas: { pessoas }, seq: 1 })).body.code, 'limite');
});

test('fotos: enviar, ler, isolamento entre hotéis e formato', async () => {
  const a = await criarHotel(amb, 'Hotel Foto A', 'fotoa@teste.com');
  const b = await criarHotel(amb, 'Hotel Foto B', 'fotob@teste.com');
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
  const enviar = async (ap, bytes) => {
    const { handle } = await import('../netlify/lib/handlers.js');
    const cookie = ap.cookie();
    return handle(new Request('http://site.test/api/foto', { method: 'POST', headers: { cookie, 'x-nf-client-connection-ip': ap.ip }, body: bytes }), amb.deps);
  };
  const r = await enviar(a.ap, jpg);
  assert.equal(r.status, 201);
  const { url } = await r.json();
  assert.match(url, /^\/api\/foto\/[a-f0-9]{32}$/);
  const { handle } = await import('../netlify/lib/handlers.js');
  const ler = (ap) => handle(new Request('http://site.test' + url, { headers: { cookie: ap.cookie() } }), amb.deps);
  const ok = await ler(a.ap);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.equal((await ler(b.ap)).status, 404);
  assert.equal((await handle(new Request('http://site.test' + url), amb.deps)).status, 401);
  assert.equal((await enviar(a.ap, Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await enviar(a.ap, Buffer.alloc(1_600_000, 1))).status, 413);
});

test('exportação: só o gerente baixa a cópia completa', async () => {
  const g = await criarHotel(amb, 'Hotel Export', 'export@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@export.com' });
  const { handle } = await import('../netlify/lib/handlers.js');
  const baixar = (ap) => handle(new Request('http://site.test/api/exportar', { headers: { cookie: ap.cookie() } }), amb.deps);
  assert.equal((await baixar(m.ap)).status, 403);
  const r = await baixar(g.ap);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="hotel-task-hotel-export-\d{4}-\d{2}-\d{2}\.json"/);
  const j = await r.json();
  assert.equal(j.dados.pessoas.length, 2);
});
