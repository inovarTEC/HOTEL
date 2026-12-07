import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ambiente, criarHotel, criarPessoa, mud } from './helpers.js';

let amb;
before(async () => { amb = await ambiente(54331); });
after(async () => { await amb.stop(); });

test('cadastro do hotel: cria conta, entra e recebe documento limpo', async () => {
  const h = await criarHotel(amb, 'Hotel Sol', 'sol@teste.com');
  assert.equal(h.user.role, 'gerente');
  assert.equal(h.hotel.nome, 'Hotel Sol');
  const r = await h.ap.get('/api/db');
  assert.equal(r.status, 200);
  assert.equal(r.body.db.hotel.limpo, true);
  assert.equal(r.body.db.pessoas.length, 1);
  assert.equal(r.body.db.chamados.length, 0);
  assert.equal(r.body.db.assinatura[0].status, 'teste');
});

test('cadastro: valida campos e recusa e-mail repetido', async () => {
  const ap = amb.aparelho();
  assert.equal((await ap.post('/api/hotel', { hotel: 'X', nome: 'Ana', email: 'a@b.com', senha: '12345678', aceite: true })).status, 400);
  assert.equal((await ap.post('/api/hotel', { hotel: 'Hotel Ok', nome: 'Ana', email: 'invalido', senha: '12345678', aceite: true })).status, 400);
  assert.equal((await ap.post('/api/hotel', { hotel: 'Hotel Ok', nome: 'Ana', email: 'a@b.com', senha: 'curta', aceite: true })).status, 400);
  assert.equal((await ap.post('/api/hotel', { hotel: 'Hotel Dup', nome: 'Ana', email: 'SOL@teste.com', senha: '12345678', aceite: true })).status, 409);
});

test('sem sessão nada funciona', async () => {
  const ap = amb.aparelho();
  for (const p of ['/api/me', '/api/ver', '/api/db', '/api/acessos']) assert.equal((await ap.get(p)).status, 401, p);
  assert.equal((await ap.post('/api/sync', {})).status, 401);
});

test('login: certo entra, errado recebe mensagem igual, logout encerra', async () => {
  await criarHotel(amb, 'Hotel Lua', 'lua@teste.com');
  const ap = amb.aparelho();
  const ruim = await ap.post('/api/login', { login: 'lua@teste.com', senha: 'errada123' });
  const inexistente = await ap.post('/api/login', { login: 'nao@existe.com', senha: 'errada123' });
  assert.equal(ruim.status, 401);
  assert.equal(ruim.body.error, inexistente.body.error);
  assert.equal((await ap.post('/api/login', { login: 'LUA@teste.com', senha: 'senha-forte-1' })).status, 200);
  assert.equal((await ap.get('/api/me')).status, 200);
  await ap.post('/api/logout');
  assert.equal((await ap.get('/api/me')).status, 401);
});

test('login: bloqueia depois de várias falhas do mesmo aparelho', async () => {
  await criarHotel(amb, 'Hotel Mar', 'mar@teste.com');
  const ap = amb.aparelho();
  for (let i = 0; i < 5; i++) assert.equal((await ap.post('/api/login', { login: 'mar@teste.com', senha: 'errada123' })).status, 401);
  assert.equal((await ap.post('/api/login', { login: 'mar@teste.com', senha: 'senha-forte-1' })).status, 429);
  // outro aparelho do dono legítimo continua entrando
  assert.equal((await amb.aparelho().post('/api/login', { login: 'mar@teste.com', senha: 'senha-forte-1' })).status, 200);
});

test('isolamento: um hotel nunca vê nem altera o outro', async () => {
  const a = await criarHotel(amb, 'Hotel A', 'a@iso.com');
  const b = await criarHotel(amb, 'Hotel B', 'b@iso.com');
  const da = (await a.ap.get('/api/db')).body.db;
  da.despesas.push({ id: 'd1', desc: 'Segredo do A', valor: 100, cr: 1, u: Date.now() });
  await a.ap.post('/api/sync', mud(da));
  const db = (await b.ap.get('/api/db')).body.db;
  assert.equal(db.hotel.nome, 'Hotel B');
  assert.equal(db.despesas.length, 0);
  // B tenta mandar dados com id igual: só entra no documento de B
  db.despesas.push({ id: 'd1', desc: 'Do B', valor: 5, cr: 1, u: Date.now() + 5 });
  await b.ap.post('/api/sync', mud(db));
  assert.equal((await a.ap.get('/api/db')).body.db.despesas[0].desc, 'Segredo do A');
});

test('sincronizar duas vezes sem mudança não sobe a versão', async () => {
  const h = await criarHotel(amb, 'Hotel Versao', 'ver@teste.com');
  const d = (await h.ap.get('/api/db')).body;
  const r1 = await h.ap.post('/api/sync', mud(d.db));
  const r2 = await h.ap.post('/api/sync', mud(d.db));
  assert.equal(r1.body.ver, r2.body.ver);
  assert.equal((await h.ap.get('/api/ver')).body.ver, r2.body.ver);
});

test('equipe: gerente cria acesso, pessoa aceita o código e entra com o perfil certo', async () => {
  const g = await criarHotel(amb, 'Hotel Equipe', 'equipe@teste.com');
  const maria = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: '81999990001' });
  assert.equal(maria.user.role, 'funcionario');
  assert.equal(maria.user.person_id, 'p2');
  const login = await amb.aparelho().post('/api/login', { login: '(81) 99999-0001', senha: maria.senha });
  assert.equal(login.status, 200);
  const lista = await g.ap.get('/api/acessos');
  assert.ok(lista.body.acessos.some((x) => x.person_id === 'p2' && x.tem_senha));
});

test('código de acesso: só serve uma vez, vence e não vale errado', async () => {
  const g = await criarHotel(amb, 'Hotel Codigo', 'codigo@teste.com');
  const doc = (await g.ap.get('/api/db')).body.db;
  doc.pessoas.push({ id: 'p2', nome: 'Pedro', papel: 'recepcao', titulo: 'x', cr: 2, u: Date.now() });
  await g.ap.post('/api/sync', mud(doc));
  const a = await g.ap.post('/api/acessos', { person_id: 'p2', login: 'pedro@teste.com' });
  assert.equal((await amb.aparelho().post('/api/aceitar-acesso', { codigo: 'AAAA-BBBB', senha: 'senha-forte-3' })).status, 400);
  assert.equal((await amb.aparelho().post('/api/aceitar-acesso', { codigo: a.body.codigo, senha: 'curta' })).status, 400);
  assert.equal((await amb.aparelho().post('/api/aceitar-acesso', { codigo: a.body.codigo, senha: 'senha-forte-3' })).status, 200);
  assert.equal((await amb.aparelho().post('/api/aceitar-acesso', { codigo: a.body.codigo, senha: 'senha-forte-4' })).status, 400);
  // código vencido
  const b = await g.ap.post('/api/acessos/novo-codigo', { person_id: 'p2' });
  await amb.db.pool.query("update users set invite_expires = now() - interval '1 minute' where person_id = 'p2'");
  assert.equal((await amb.aparelho().post('/api/aceitar-acesso', { codigo: b.body.codigo, senha: 'senha-forte-5' })).status, 400);
});

test('só gerente gerencia acessos', async () => {
  const g = await criarHotel(amb, 'Hotel Gestao', 'gestao@teste.com');
  const s = await criarPessoa(amb, g, { id: 'p2', nome: 'Sup', papel: 'supervisor', login: 'sup@gestao.com' });
  assert.equal((await s.ap.get('/api/acessos')).status, 403);
  assert.equal((await s.ap.post('/api/acessos', { person_id: 'p1', login: 'x@y.com' })).status, 403);
});

test('permissão no servidor: camareira não altera equipe, finanças nem plano', async () => {
  const g = await criarHotel(amb, 'Hotel Perm', 'perm@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@perm.com' });
  const doc = (await m.ap.get('/api/db')).body.db;
  // tentativas de fraude
  doc.pessoas.find((p) => p.id === 'p2').papel = 'gerente';
  doc.pessoas.push({ id: 'p9', nome: 'Intruso', papel: 'gerente', titulo: 'x', cr: 9, u: Date.now() + 10 });
  doc.despesas.push({ id: 'dx', desc: 'Falsa', valor: 1, cr: 1, u: Date.now() });
  doc.assinatura[0] = { id: 'plano', plano: 'premium', status: 'ativa', venc: '2099-01-01', pagamentos: [], u: Date.now() + 99999 };
  doc.hotel.nome = 'Hackeado';
  // ação legítima
  doc.chamados.push({ id: 'c1', local: 'Apto 1', cat: 'eletrica', problema: 'Lâmpada', status: 'aberto', msgs: [], hist: [], cr: 5, u: Date.now() });
  const r = await m.ap.post('/api/sync', mud(doc));
  assert.equal(r.status, 200);
  const novo = (await g.ap.get('/api/db')).body.db;
  assert.equal(novo.pessoas.length, 2);
  assert.equal(novo.pessoas.find((p) => p.id === 'p2').papel, 'funcionario');
  assert.equal(novo.despesas.length, 0);
  assert.equal(novo.assinatura[0].plano, 'profissional');
  assert.equal(novo.hotel.nome, 'Hotel Perm');
  assert.equal(novo.chamados.length, 1);
  assert.equal((await m.ap.get('/api/me')).body.user.role, 'funcionario');
});

test('leitura: financeiro e salários só para o gerente', async () => {
  const g = await criarHotel(amb, 'Hotel Leitura', 'leitura@teste.com');
  const doc = (await g.ap.get('/api/db')).body.db;
  doc.pessoas[0].salario = 9000; doc.pessoas[0].vinculo = 'fixo';
  doc.despesas.push({ id: 'd1', desc: 'Energia', valor: 1000, cr: 1, u: Date.now() });
  doc.lancamentos.push({ id: 'l1', pessoa: 'p3', valor: 50, cr: 1, u: 1 }, { id: 'l2', pessoa: 'p9', valor: 70, cr: 2, u: 1 });
  await g.ap.post('/api/sync', mud(doc));
  const gd = (await g.ap.get('/api/db')).body.db;
  assert.equal(gd.pessoas[0].salario, 9000);
  assert.equal(gd.despesas.length, 1);
  const s = await criarPessoa(amb, g, { id: 'p2', nome: 'Sup', papel: 'supervisor', login: 'sup@leitura.com' });
  const pr = await criarPessoa(amb, g, { id: 'p3', nome: 'Carlos', papel: 'profissional', login: 'carlos@leitura.com' });
  const sd = (await s.ap.get('/api/db')).body.db;
  assert.equal(sd.despesas.length, 0);
  assert.equal(sd.pessoas[0].salario, undefined);
  const pd = (await pr.ap.get('/api/db')).body.db;
  assert.deepEqual(pd.lancamentos.map((l) => l.id), ['l1']);
});

test('troca de senha derruba as outras sessões', async () => {
  const g = await criarHotel(amb, 'Hotel Senha', 'senha@teste.com');
  const outro = amb.aparelho();
  await outro.post('/api/login', { login: 'senha@teste.com', senha: 'senha-forte-1' });
  assert.equal((await outro.get('/api/me')).status, 200);
  assert.equal((await g.ap.post('/api/senha', { atual: 'errada-123', nova: 'nova-senha-99' })).status, 401);
  assert.equal((await g.ap.post('/api/senha', { atual: 'senha-forte-1', nova: 'nova-senha-99' })).status, 200);
  assert.equal((await outro.get('/api/me')).status, 401);
  assert.equal((await g.ap.get('/api/me')).status, 200);
  assert.equal((await amb.aparelho().post('/api/login', { login: 'senha@teste.com', senha: 'nova-senha-99' })).status, 200);
});

test('suspender a pessoa na equipe corta o acesso na hora', async () => {
  const g = await criarHotel(amb, 'Hotel Suspende', 'susp@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@susp.com' });
  const doc = (await g.ap.get('/api/db')).body.db;
  const p = doc.pessoas.find((x) => x.id === 'p2'); p.ativo = false; p.u = Date.now() + 100;
  await g.ap.post('/api/sync', mud(doc));
  assert.equal((await m.ap.get('/api/me')).status, 401);
  assert.equal((await amb.aparelho().post('/api/login', { login: 'maria@susp.com', senha: m.senha })).status, 403);
});

test('o hotel nunca fica sem gerente ativo', async () => {
  const g = await criarHotel(amb, 'Hotel Unico', 'unico@teste.com');
  const doc = (await g.ap.get('/api/db')).body.db;
  doc.pessoas[0].ativo = false; doc.pessoas[0].u = Date.now() + 100;
  const r = await g.ap.post('/api/sync', mud(doc));
  assert.equal(r.status, 409);
  assert.equal((await g.ap.get('/api/me')).status, 200);
  assert.equal((await g.ap.get('/api/db')).body.db.pessoas[0].ativo, undefined);
});

test('hotel suspenso pelo dono não entra', async () => {
  const g = await criarHotel(amb, 'Hotel Bloq', 'bloq@teste.com');
  await amb.db.pool.query("update hotels set suspended = true where nome = 'Hotel Bloq'");
  assert.equal((await g.ap.get('/api/me')).status, 403);
  assert.equal((await amb.aparelho().post('/api/login', { login: 'bloq@teste.com', senha: 'senha-forte-1' })).status, 403);
});

test('origem de outro site é recusada nos pedidos que gravam', async () => {
  const { handle } = await import('../netlify/lib/handlers.js');
  const res = await handle(new Request('http://site.test/api/login', { method: 'POST', headers: { origin: 'http://malicioso.test', 'content-type': 'application/json' }, body: '{}' }), amb.deps);
  assert.equal(res.status, 403);
});

test('convidado: vê só o chamado, responde, e não altera mais nada', async () => {
  const g = await criarHotel(amb, 'Hotel Convite', 'convite@teste.com');
  const doc = (await g.ap.get('/api/db')).body.db;
  const token = 'abc123def456ghi789';
  doc.despesas.push({ id: 'd1', desc: 'Interna', valor: 1, cr: 1, u: 1 });
  doc.chamados.push(
    { id: 'c1', local: 'Apto 1', cat: 'eletrica', problema: 'Tomada', status: 'aberto', msgs: [], hist: [], cr: 2, u: Date.now(), convite: { token, nome: 'João', fase: 'visualizacao', validade: new Date(Date.now() + 36e5).toISOString() } },
    { id: 'c2', local: 'Apto 2', cat: 'ar', problema: 'Outro', status: 'aberto', msgs: [], hist: [], cr: 1, u: Date.now() });
  await g.ap.post('/api/sync', mud(doc));
  const ap = amb.aparelho();
  assert.equal((await ap.get('/api/convite?token=naoexiste1234')).status, 404);
  const v = await ap.get('/api/convite?token=' + token);
  assert.equal(v.status, 200);
  assert.deepEqual(v.body.db.chamados.map((c) => c.id), ['c1']);
  assert.equal(v.body.db.despesas.length, 0);
  assert.equal(v.body.db.pessoas.length, 0);
  // responde interesse; tenta também mexer no que não pode
  const c = v.body.db.chamados[0];
  c.convite.interesse = 'sim'; c.convite.fase = 'liberado'; c.status = 'concluido'; c.problema = 'Alterado';
  const w = await ap.post('/api/convite', { token, chamado: c });
  assert.equal(w.status, 200);
  const salvo = (await g.ap.get('/api/db')).body.db.chamados.find((x) => x.id === 'c1');
  assert.equal(salvo.convite.interesse, 'sim');
  assert.equal(salvo.convite.fase, 'visualizacao');
  assert.equal(salvo.status, 'aberto');
  assert.equal(salvo.problema, 'Tomada');
});

test('convidado: fluxo liberado inicia e conclui; link cancelado não grava', async () => {
  const g = await criarHotel(amb, 'Hotel Fluxo', 'fluxo@teste.com');
  const doc = (await g.ap.get('/api/db')).body.db;
  const token = 'zzz111yyy222xxx333';
  doc.chamados.push({ id: 'c1', local: 'Apto 1', cat: 'eletrica', problema: 'Tomada', status: 'aceito', msgs: [], hist: [], cr: 2, u: Date.now(), responsavel: 'gzzz111', convite: { token, nome: 'João', fase: 'liberado', nivel: 'completo' } });
  await g.ap.post('/api/sync', mud(doc));
  const ap = amb.aparelho();
  let c = (await ap.get('/api/convite?token=' + token)).body.db.chamados[0];
  c.status = 'andamento'; c.hist.push({ t: 'x', txt: 'Iniciou o serviço', quem: 'gzzz11' });
  assert.equal((await ap.post('/api/convite', { token, chamado: c })).body.db.chamados[0].status, 'andamento');
  c = (await ap.get('/api/convite?token=' + token)).body.db.chamados[0];
  c.status = 'aprovacao'; c.convite.resultado = { valor: '80', material: 'fio', limpo: true };
  const r = await ap.post('/api/convite', { token, chamado: c });
  assert.equal(r.body.db.chamados[0].status, 'aprovacao');
  assert.equal(r.body.db.chamados[0].convite.resultado.valor, '80');
  // gerente cancela
  const d2 = (await g.ap.get('/api/db')).body.db;
  const cc = d2.chamados.find((x) => x.id === 'c1'); cc.convite.fase = 'cancelado'; cc.u = Date.now() + 1000;
  await g.ap.post('/api/sync', mud(d2));
  c.status = 'concluido';
  const x = await ap.post('/api/convite', { token, chamado: c });
  assert.equal(x.status, 200);
  assert.equal((await g.ap.get('/api/db')).body.db.chamados[0].status, 'aprovacao');
});

test('quem não é supervisor nunca recebe o código do link do convidado', async () => {
  const g = await criarHotel(amb, 'Hotel Token', 'token@teste.com');
  const doc = (await g.ap.get('/api/db')).body.db;
  doc.chamados.push({ id: 'c1', local: 'A', cat: 'eletrica', problema: 'T', status: 'aberto', msgs: [], hist: [], cr: 1, u: Date.now(), convite: { token: 'tok123tok123tok123', nome: 'J', fase: 'visualizacao', validade: new Date(Date.now() + 36e5).toISOString() } });
  await g.ap.post('/api/sync', mud(doc));
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@token.com' });
  const md = (await m.ap.get('/api/db')).body.db;
  assert.equal(md.chamados[0].convite.token, undefined);
  md.chamados[0].msgs.push({ de: 'p2', txt: 'oi', t: 'x' }); md.chamados[0].u = Date.now() + 5000;
  await m.ap.post('/api/sync', mud(md));
  assert.equal((await g.ap.get('/api/db')).body.db.chamados[0].convite.token, 'tok123tok123tok123');
});

test('delta: o aparelho recebe só o que mudou depois da última versão dele', async () => {
  const g = await criarHotel(amb, 'Hotel Delta', 'delta@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@delta.com' });
  const cheio = (await g.ap.get('/api/db')).body;
  const desdeG = cheio.ver;
  // Maria registra um problema
  const md = (await m.ap.get('/api/db')).body;
  const chamado = { id: 'c1', local: 'Apto 1', cat: 'eletrica', problema: 'Lâmpada', status: 'aberto', msgs: [], hist: [], cr: 9, u: Date.now() };
  const r = await m.ap.post('/api/sync', { desde: md.ver, mudancas: { chamados: [chamado] }, seq: 1 });
  assert.equal(r.status, 200);
  // o gerente pede só o que mudou
  const d = (await g.ap.get('/api/db?desde=' + desdeG)).body;
  assert.deepEqual(Object.keys(d.db).sort(), ['chamados', 'seq']);
  assert.equal(d.db.chamados.length, 1);
  assert.equal(d.db.hotel, undefined);
  // sem novidade: nada além do número
  const vazio = (await g.ap.get('/api/db?desde=' + d.ver)).body;
  assert.deepEqual(Object.keys(vazio.db), ['seq']);
});

test('delta: a resposta do envio traz as mudanças dos outros e não repete o que já estava', async () => {
  const g = await criarHotel(amb, 'Hotel Delta2', 'delta2@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@delta2.com' });
  const base = (await m.ap.get('/api/db')).body.ver;
  const c = (id) => ({ id, local: 'A', cat: 'ar', problema: 'x', status: 'aberto', msgs: [], hist: [], cr: 1, u: Date.now() });
  const a = await g.ap.post('/api/sync', { desde: base, mudancas: { chamados: [c('c1')] }, seq: 1 });
  const b = await m.ap.post('/api/sync', { desde: base, mudancas: { chamados: [c('c2')] }, seq: 1 });
  assert.deepEqual(b.body.db.chamados.map((x) => x.id).sort(), ['c1', 'c2']);
  const b2 = await m.ap.post('/api/sync', { desde: b.body.ver, mudancas: {}, seq: 1 });
  assert.equal(b2.body.ver, b.body.ver);
  assert.equal(b2.body.db.chamados, undefined);
  assert.ok(a.body.ver < b.body.ver);
});

test('delta: lixo e listas sem permissão são ignorados', async () => {
  const g = await criarHotel(amb, 'Hotel Lixo', 'lixo@teste.com');
  const m = await criarPessoa(amb, g, { id: 'p2', nome: 'Maria', papel: 'funcionario', login: 'maria@lixo.com' });
  const base = (await m.ap.get('/api/db')).body.ver;
  const r = await m.ap.post('/api/sync', { desde: base, seq: 1, mudancas: {
    despesas: [{ id: 'd1', valor: 1, u: 1 }], pessoas: [{ id: 'p9', papel: 'gerente', u: 99 }],
    chamados: [null, 5, { semId: true }, { id: 'x'.repeat(500) }, { id: 'ok1', status: 'aberto', msgs: [], hist: [], cr: 1, u: 1 }],
    inexistente: [{ id: 'z' }] } });
  assert.equal(r.status, 200);
  const d = (await g.ap.get('/api/db')).body.db;
  assert.equal(d.despesas.length, 0);
  assert.equal(d.pessoas.length, 2);
  assert.deepEqual(d.chamados.map((x) => x.id), ['ok1']);
  assert.equal((await m.ap.post('/api/sync', { desde: 1 })).status, 400);
});

test('delta: a resposta do convidado também chega aos outros aparelhos', async () => {
  const g = await criarHotel(amb, 'Hotel DeltaG', 'deltag@teste.com');
  const token = 'dgd111dgd222dgd333';
  const d0 = (await g.ap.get('/api/db')).body;
  const chamado = { id: 'c1', local: 'A', cat: 'ar', problema: 'x', status: 'aberto', msgs: [], hist: [], cr: 1, u: Date.now(), convite: { token, nome: 'J', fase: 'visualizacao', validade: new Date(Date.now() + 36e5).toISOString() } };
  const e = await g.ap.post('/api/sync', { desde: d0.ver, mudancas: { chamados: [chamado] }, seq: 1 });
  const ap = amb.aparelho();
  const c = (await ap.get('/api/convite?token=' + token)).body.db.chamados[0];
  c.convite.interesse = 'sim';
  await ap.post('/api/convite', { token, chamado: c });
  const d = (await g.ap.get('/api/db?desde=' + e.body.ver)).body;
  assert.equal(d.db.chamados[0].convite.interesse, 'sim');
});
