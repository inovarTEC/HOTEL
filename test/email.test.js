import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ambiente, criarHotel, mud } from './helpers.js';
import { descartavel, emailCanon } from '../netlify/lib/security.js';

let amb;
before(async () => { amb = await ambiente(54335); });
after(async () => { await amb.stop(); });

const reg = (ap, email, extra = {}) => ap.post('/api/hotel', { hotel: 'Hotel Novo', nome: 'Ana Lima', email, senha: 'senha-forte-1', aceite: true, ...extra });

test('funções puras: descartável e forma única do e-mail', () => {
  assert.equal(descartavel('x@mailinator.com'), true);
  assert.equal(descartavel('x@sub.yopmail.com'), true);
  assert.equal(descartavel('x@hotelsol.com.br'), false);
  assert.equal(emailCanon('Jo.ao+hotel@gmail.com'), 'joao@gmail.com');
  assert.equal(emailCanon('a.b@empresa.com'), 'a.b@empresa.com');
});

test('cadastro: conta nasce pendente, sem teste, e o envio de alterações é bloqueado', async () => {
  const ap = amb.aparelho();
  const r = await reg(ap, 'novo1@teste.com');
  assert.equal(r.status, 201);
  assert.equal(r.body.plano.status, 'pendente');
  assert.equal(r.body.email_enviado, true);
  assert.ok(amb.token('novo1@teste.com'));
  const g = await ap.get('/api/db');
  assert.equal(g.status, 200);
  assert.equal(g.body.db.assinatura[0].status, 'pendente');
  const doc = g.body.db;
  doc.pessoas[0].nome = 'Mudou';
  const s = await ap.post('/api/sync', mud(doc));
  assert.equal(s.status, 402);
  assert.equal(s.body.code, 'email_pendente');
  assert.equal((await ap.post('/api/checkout', { tier: 'essencial', period: 'mensal' })).status, 402);
  const foto = await ap.post('/api/foto', {});
  assert.equal(foto.status, 402);
});

test('confirmar: começa o teste de 14 dias, libera o envio e o link só vale uma vez', async () => {
  const ap = amb.aparelho();
  await reg(ap, 'novo2@teste.com');
  const tk = amb.token('novo2@teste.com');
  assert.equal((await ap.post('/api/confirmar', { token: 'lixo' })).status, 400);
  assert.equal((await ap.post('/api/confirmar', { token: tk })).status, 200);
  assert.equal((await ap.post('/api/confirmar', { token: tk })).status, 400);
  const me = (await ap.get('/api/me')).body;
  assert.equal(me.plano.status, 'teste');
  assert.equal(me.plano.dias, 14);
  const g = (await ap.get('/api/db')).body.db;
  assert.equal(g.assinatura[0].status, 'teste');
  g.pessoas[0].nome = 'Gerente Novo Nome';
  assert.equal((await ap.post('/api/sync', mud(g))).status, 200);
});

test('link vencido (24 horas) é recusado', async () => {
  const ap = amb.aparelho();
  await reg(ap, 'novo3@teste.com');
  const tk = amb.token('novo3@teste.com');
  amb.relogio.t += 25 * 36e5;
  assert.equal((await ap.post('/api/confirmar', { token: tk })).status, 400);
  amb.relogio.t -= 25 * 36e5;
});

test('descartável é recusado e Gmail com ponto ou + conta como o mesmo e-mail', async () => {
  const ap = amb.aparelho();
  assert.equal((await reg(ap, 'quem@mailinator.com')).status, 400);
  await criarHotel(amb, 'Hotel Gmail', 'pessoa@gmail.com');
  assert.equal((await reg(amb.aparelho(), 'p.essoa+x@gmail.com')).status, 409);
});

test('e-mail de conta nunca confirmada pode ser cadastrado de novo; o link antigo morre', async () => {
  await reg(amb.aparelho(), 'preso@teste.com');
  const velho = amb.token('preso@teste.com');
  const ap2 = amb.aparelho();
  assert.equal((await reg(ap2, 'preso@teste.com')).status, 201);
  assert.equal((await ap2.post('/api/confirmar', { token: velho })).status, 400);
  assert.equal((await ap2.post('/api/confirmar', { token: amb.token('preso@teste.com') })).status, 200);
  assert.equal((await reg(amb.aparelho(), 'preso@teste.com')).status, 409);
});

test('limite de cadastros por endereço: 5 por hora', async () => {
  const ip = '10.9.9.9';
  for (let i = 0; i < 5; i++) assert.equal((await reg(amb.aparelho(ip), `lote${i}@teste.com`)).status, 201);
  assert.equal((await reg(amb.aparelho(ip), 'lote5@teste.com')).status, 429);
});

test('reenvio: exige conta pendente, vale 3 por hora e o link novo invalida o antigo', async () => {
  const ap = amb.aparelho();
  await reg(ap, 'reenvio@teste.com');
  const primeiro = amb.token('reenvio@teste.com');
  assert.equal((await ap.post('/api/reenviar')).status, 200);
  assert.equal((await ap.post('/api/reenviar')).status, 200);
  assert.equal((await ap.post('/api/reenviar')).status, 200);
  assert.equal((await ap.post('/api/reenviar')).status, 429);
  assert.equal((await ap.post('/api/confirmar', { token: primeiro })).status, 400);
  assert.equal((await ap.post('/api/confirmar', { token: amb.token('reenvio@teste.com') })).status, 200);
  assert.equal((await ap.post('/api/reenviar')).body.ja_confirmado, true);
  assert.equal((await amb.aparelho().post('/api/reenviar')).status, 401);
});

test('corrigir e-mail: só antes de confirmar, manda o link para o novo endereço', async () => {
  const ap = amb.aparelho();
  await reg(ap, 'erradoo@teste.com');
  assert.equal((await ap.post('/api/email', { email: 'x@mailinator.com' })).status, 400);
  const r = await ap.post('/api/email', { email: 'Certo@Teste.com' });
  assert.equal(r.status, 200);
  assert.equal(r.body.login, 'certo@teste.com');
  assert.equal((await ap.post('/api/confirmar', { token: amb.token('certo@teste.com') })).status, 200);
  assert.equal((await amb.aparelho().post('/api/login', { login: 'certo@teste.com', senha: 'senha-forte-1' })).status, 200);
  assert.equal((await ap.post('/api/email', { email: 'outro@teste.com' })).status, 400);
});

test('falha do Brevo: a conta é criada, avisa e o reenvio resolve', async () => {
  amb.email.falhar = true;
  const ap = amb.aparelho();
  const r = await reg(ap, 'brevo@teste.com');
  assert.equal(r.status, 201);
  assert.equal(r.body.email_enviado, false);
  assert.equal((await ap.post('/api/reenviar')).status, 502);
  amb.email.falhar = false;
  assert.equal((await ap.post('/api/reenviar')).status, 200);
});

test('recuperar senha: resposta igual para qualquer e-mail, link de uso único derruba sessões', async () => {
  const g = await criarHotel(amb, 'Hotel Esqueci', 'esqueci@teste.com');
  const antes = amb.email.enviadas.length;
  const ap = amb.aparelho();
  const a = await ap.post('/api/esqueci', { email: 'nao-existe@teste.com' });
  const b = await ap.post('/api/esqueci', { email: 'esqueci@teste.com' });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.deepEqual(a.body, b.body);
  assert.equal(amb.email.enviadas.length, antes + 1);
  const tk = amb.token('esqueci@teste.com', 'redefinir');
  assert.ok(tk);
  assert.equal((await ap.post('/api/redefinir', { token: tk, senha: 'curta' })).status, 400);
  assert.equal((await ap.post('/api/redefinir', { token: tk, senha: 'nova-senha-123' })).status, 200);
  assert.equal((await ap.post('/api/redefinir', { token: tk, senha: 'outra-senha-123' })).status, 400);
  assert.equal((await g.ap.get('/api/me')).status, 401);
  assert.equal((await amb.aparelho().post('/api/login', { login: 'esqueci@teste.com', senha: 'senha-forte-1' })).status, 401);
  assert.equal((await amb.aparelho().post('/api/login', { login: 'esqueci@teste.com', senha: 'nova-senha-123' })).status, 200);
  assert.equal((await ap.post('/api/esqueci', { email: 'celular' })).status, 400);
});

test('contas antigas (antes da etapa 4) continuam confirmadas: equipe confirma ao aceitar o código', async () => {
  const g = await criarHotel(amb, 'Hotel Equipe', 'equipe@teste.com');
  const d = (await g.ap.get('/api/db')).body.db;
  d.pessoas.push({ id: 'p9', nome: 'Rita', papel: 'funcionario', titulo: 'Camareira', dias: [1, 2, 3, 4, 5], ini: '08:00', fim: '17:00', cr: 2, u: Date.now() });
  await g.ap.post('/api/sync', mud(d));
  const a = await g.ap.post('/api/acessos', { person_id: 'p9', login: '81999990000' });
  const ap = amb.aparelho();
  const r = await ap.post('/api/aceitar-acesso', { codigo: a.body.codigo, senha: 'senha-forte-2' });
  assert.equal(r.status, 200);
  assert.equal(r.body.plano.status, 'teste');
});

test('limite diário de e-mails protege a recuperação de senha', async () => {
  await criarHotel(amb, 'Hotel Cota', 'cota@teste.com');
  for (let i = 0; i < 205; i++) await amb.deps.repo.recordAttempt({ kind: 'email', login: 'x@x.com', ip: 'cota', ok: true });
  assert.equal((await reg(amb.aparelho(), 'semcota@teste.com')).status, 503);
  const antes = amb.email.enviadas.length;
  await amb.aparelho().post('/api/esqueci', { email: 'cota@teste.com' });
  assert.equal(amb.email.enviadas.length, antes + 1);
});
