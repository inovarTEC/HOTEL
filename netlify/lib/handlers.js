import { json, readJson, clientIp, originOk } from './http.js';
import { hashPassword, verifyPassword, newInviteCode, inviteHash, normalizeLogin, isEmail, descartavel, emailCanon, newEmailToken, emailTokenHash } from './security.js';
import { RESERVA_CONFIRMAR, RESERVA_TOTAL, msgConfirmar, msgRedefinir } from './email.js';
import { HttpError, fail, clean, validSenha, cookieHeaders, issue, userOut, hotelOut, auth, limite, CONVITE_DIAS } from './base.js';
import { checkout, webhook, planoAtual } from './cobranca.js';
import { enviarFoto, lerFoto, exportar } from './fotos.js';
import { planoDe } from './plans.js';
import { PLANOS } from '../../config/planos.js';
import { LISTS, ROLES, filtrarLeitura, vazio } from './perms.js';
import { aplicarMudancas, recorte, documento } from './delta.js';
import { novoHotel } from './novoHotel.js';

/* ---------- conta e sessão ---------- */

const SEM_ENVIO = 'No momento não conseguimos enviar e-mails. Tente de novo mais tarde.';

async function podeEnviar(deps, teto) {
  return (await deps.repo.countRecent({ kind: 'email', minutes: 1440 })) < teto;
}

// Gera o link de uso único (só o hash fica no banco) e envia. Cada envio conta no limite diário do Brevo.
async function enviarLink(req, deps, { userId, para, kind }) {
  const token = newEmailToken(), conf = kind === 'confirmar';
  await deps.repo.createEmailToken({ userId, kind, hash: emailTokenHash(token), expires: new Date(deps.now() + (conf ? 24 * 36e5 : 36e5)) });
  const link = `${deps.siteUrl() || new URL(req.url).origin}/?${conf ? 'confirmar' : 'redefinir'}=${token}`;
  const m = conf ? msgConfirmar(link) : msgRedefinir(link);
  await deps.email.enviar({ para, assunto: m.assunto, texto: m.texto, html: m.html, link });
  await deps.repo.recordAttempt({ kind: 'email', login: para, ip: clientIp(req), ok: true });
}

function emailNovo(v) {
  const login = normalizeLogin(v);
  if (!login || !isEmail(login)) fail(400, 'Informe um e-mail válido.');
  if (descartavel(login)) fail(400, 'E-mails temporários não são aceitos. Use o seu e-mail de verdade.');
  return { login, canon: emailCanon(login) };
}

// E-mail já usado: conta que nunca confirmou é apagada e dá lugar ao novo cadastro; conta confirmada recusa.
async function liberarEmail(deps, { login, canon }, souEu) {
  const ex = await deps.repo.emailEmUso(login, canon);
  if (!ex || ex.id === souEu) return;
  if (ex.pendente && ex.role === 'gerente') await deps.repo.apagarHotelPendente(ex.hotel_id);
  else fail(409, 'Já existe uma conta com este e-mail.');
}

async function registrarHotel(req, deps) {
  const b = await readJson(req, 20_000);
  const hotel = clean(b.hotel, 120), nome = clean(b.nome, 80);
  if (hotel.length < 2) fail(400, 'Informe o nome do hotel.');
  if (nome.length < 2) fail(400, 'Informe o seu nome.');
  const { login, canon } = emailNovo(b.email);
  if (!validSenha(b.senha)) fail(400, 'A senha precisa ter de 8 a 128 caracteres.');
  if (b.aceite !== true) fail(400, 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.');
  const ip = clientIp(req);
  if ((await deps.repo.countRegistrations(ip, 60)) >= 5) fail(429, 'Muitos cadastros deste endereço. Tente mais tarde.');
  await deps.repo.recordAttempt({ kind: 'register', login, ip, ok: true });
  await liberarEmail(deps, { login, canon }, null);
  if (!(await podeEnviar(deps, RESERVA_CONFIRMAR))) fail(503, SEM_ENVIO);
  let ids;
  try {
    // O teste de 14 dias só começa quando o e-mail for confirmado (trial_end fica vazio até lá).
    ids = await deps.repo.createHotel({ nome: hotel, login, canon, passHash: await hashPassword(b.senha), trialEnd: null, termsVersion: TERMOS_VERSAO, doc: novoHotel({ hotel, nome, trialEnd: null, agora: new Date(deps.now()) }) });
  } catch (e) {
    if (e.code === '23505') fail(409, 'Já existe uma conta com este e-mail.');
    throw e;
  }
  let emailEnviado = true;
  try { await enviarLink(req, deps, { userId: ids.userId, para: login, kind: 'confirmar' }); }
  catch (e) { emailEnviado = false; console.error('envio de confirmação', e && e.message); }
  if (Math.random() < 0.1) await deps.repo.limparPendentes(7);
  const s = await deps.repo.getSession(ids.userId);
  return json(201, { user: userOut(s), hotel: hotelOut(s), plano: planoDe(s, deps.now()), email_enviado: emailEnviado }, cookieHeaders(deps, issue(deps, s)));
}

// Link do e-mail: confirma, e só agora o teste de 14 dias começa.
async function confirmarEmail(req, deps) {
  const b = await readJson(req, 5_000), ip = clientIp(req);
  await limite(deps.repo, { kind: 'invite', ip });
  const r = typeof b.token === 'string' && b.token.length <= 100 ? await deps.repo.confirmarEmail(emailTokenHash(b.token), new Date(deps.now()), PLANOS.testeDias) : null;
  await deps.repo.recordAttempt({ kind: 'invite', ip, ok: !!r });
  if (!r) fail(400, 'Link inválido ou vencido. Entre na sua conta e peça um novo link.');
  return json(200, { ok: true });
}

async function reenviarLink(req, deps) {
  const s = await auth(req, deps);
  if (s.confirmado) return json(200, { ok: true, ja_confirmado: true });
  const ip = clientIp(req);
  if ((await deps.repo.countRecent({ kind: 'resend', login: s.login, minutes: 60 })) >= 3) fail(429, 'Você já pediu o link 3 vezes na última hora. Confira a caixa de spam ou tente de novo mais tarde.');
  if ((await deps.repo.countRecent({ kind: 'resend', ip, minutes: 60 })) >= 10) fail(429, 'Muitos pedidos deste endereço. Tente mais tarde.');
  if (!(await podeEnviar(deps, RESERVA_CONFIRMAR))) fail(503, SEM_ENVIO);
  await deps.repo.recordAttempt({ kind: 'resend', login: s.login, ip, ok: true });
  try { await enviarLink(req, deps, { userId: s.id, para: s.login, kind: 'confirmar' }); }
  catch (e) { console.error('reenvio', e && e.message); fail(502, 'Não foi possível enviar agora. Tente de novo em alguns minutos.'); }
  return json(200, { ok: true });
}

// Digitou o e-mail errado: corrige enquanto a conta não foi confirmada e manda o link para o novo endereço.
async function corrigirEmail(req, deps) {
  const s = await auth(req, deps, ['gerente']);
  if (s.confirmado) fail(400, 'Seu e-mail já foi confirmado.');
  const b = await readJson(req, 5_000), ip = clientIp(req), novo = emailNovo(b.email);
  if ((await deps.repo.countRecent({ kind: 'resend', ip, minutes: 60 })) >= 10) fail(429, 'Muitos pedidos deste endereço. Tente mais tarde.');
  if (!(await podeEnviar(deps, RESERVA_CONFIRMAR))) fail(503, SEM_ENVIO);
  await liberarEmail(deps, novo, s.id);
  try { if (!(await deps.repo.mudarEmail(s.id, novo.login, novo.canon))) fail(400, 'Seu e-mail já foi confirmado.'); }
  catch (e) { if (e.code === '23505') fail(409, 'Já existe uma conta com este e-mail.'); throw e; }
  await deps.repo.recordAttempt({ kind: 'resend', login: novo.login, ip, ok: true });
  try { await enviarLink(req, deps, { userId: s.id, para: novo.login, kind: 'confirmar' }); }
  catch (e) { console.error('envio ao corrigir e-mail', e && e.message); fail(502, 'E-mail corrigido, mas o envio falhou. Toque em reenviar.'); }
  return json(200, { ok: true, login: novo.login });
}

// Recuperação de senha. A resposta é sempre a mesma, exista a conta ou não.
async function esqueciSenha(req, deps) {
  const b = await readJson(req, 5_000), ip = clientIp(req), login = normalizeLogin(b.email);
  if (!login || !isEmail(login)) fail(400, 'Informe o e-mail da sua conta. Quem entra com celular deve pedir um novo código ao gerente.');
  if ((await deps.repo.countRecent({ kind: 'reset', ip, minutes: 60 })) >= 10) fail(429, 'Muitos pedidos deste endereço. Tente mais tarde.');
  const demais = (await deps.repo.countRecent({ kind: 'reset', login, minutes: 60 })) >= 3;
  await deps.repo.recordAttempt({ kind: 'reset', login, ip, ok: true });
  if (!demais) {
    try {
      const u = await deps.repo.getUserByLogin(login);
      if (u && u.active && u.confirmado && u.pass_hash && (await podeEnviar(deps, RESERVA_TOTAL))) await enviarLink(req, deps, { userId: u.id, para: login, kind: 'redefinir' });
      else if (u && u.active && !u.confirmado && (await podeEnviar(deps, RESERVA_CONFIRMAR))) await enviarLink(req, deps, { userId: u.id, para: login, kind: 'confirmar' });
    } catch (e) { console.error('esqueci', e && e.message); }
  }
  return json(200, { ok: true });
}

async function redefinirSenha(req, deps) {
  const b = await readJson(req, 5_000), ip = clientIp(req);
  await limite(deps.repo, { kind: 'invite', ip });
  if (!validSenha(b.senha)) fail(400, 'A senha precisa ter de 8 a 128 caracteres.');
  const r = typeof b.token === 'string' && b.token.length <= 100 ? await deps.repo.redefinirSenha(emailTokenHash(b.token), new Date(deps.now()), await hashPassword(b.senha)) : null;
  await deps.repo.recordAttempt({ kind: 'invite', ip, ok: !!r });
  if (!r) fail(400, 'Link inválido ou vencido. Peça um novo.');
  return json(200, { ok: true });
}

async function entrar(req, deps) {
  const b = await readJson(req, 10_000);
  const login = normalizeLogin(b.login), ip = clientIp(req);
  await limite(deps.repo, { kind: 'login', ip, login });
  const u = login ? await deps.repo.getUserByLogin(login) : null;
  const ok = !!u && !!u.pass_hash && (await verifyPassword(String(b.senha || ''), u.pass_hash));
  await deps.repo.recordAttempt({ kind: 'login', login, ip, ok });
  if (!ok) fail(401, 'Login ou senha incorretos.');
  const s = await deps.repo.getSession(u.id);
  if (!s.active || s.suspended) fail(403, 'Este acesso está suspenso. Fale com o gerente do hotel.', 'suspended');
  await deps.repo.touchLogin(s.id);
  return json(200, { user: userOut(s), hotel: hotelOut(s), plano: planoDe(s, deps.now()) }, cookieHeaders(deps, issue(deps, s)));
}

const sair = async (req, deps) => json(200, { ok: true }, cookieHeaders(deps, null));

async function eu(req, deps) {
  const s = await auth(req, deps);
  return json(200, { user: userOut(s), hotel: hotelOut(s), plano: planoDe(s, deps.now()) });
}

async function trocarSenha(req, deps) {
  const s = await auth(req, deps);
  const b = await readJson(req, 10_000);
  if (!validSenha(b.nova)) fail(400, 'A nova senha precisa ter de 8 a 128 caracteres.');
  await limite(deps.repo, { kind: 'login', ip: clientIp(req), login: s.login });
  const ok = await verifyPassword(String(b.atual || ''), await deps.repo.getPassHash(s.id));
  await deps.repo.recordAttempt({ kind: 'login', login: s.login, ip: clientIp(req), ok });
  if (!ok) fail(401, 'A senha atual está incorreta.');
  const r = await deps.repo.setPassword(s.id, await hashPassword(b.nova));
  return json(200, { ok: true }, cookieHeaders(deps, issue(deps, { ...s, token_version: r.token_version })));
}

/* ---------- acessos da equipe (só gerente) ---------- */

const vence = (deps) => new Date(deps.now() + CONVITE_DIAS * 864e5);

async function listarAcessos(req, deps) {
  const s = await auth(req, deps, ['gerente']);
  const rows = await deps.repo.listUsers(s.hotel_id);
  return json(200, { acessos: rows.map((r) => ({ person_id: r.person_id, login: r.login, role: r.role, ativo: r.active, tem_senha: r.tem_senha, convite_valido: r.convite_valido })) });
}

async function criarAcesso(req, deps) {
  const s = await auth(req, deps, ['gerente']);
  const b = await readJson(req, 10_000);
  const login = normalizeLogin(b.login);
  if (!login) fail(400, 'Informe um e-mail ou um celular com DDD.');
  const row = await deps.repo.getDoc(s.hotel_id);
  const pessoa = (row.doc.pessoas || []).find((p) => p.id === b.person_id);
  if (!pessoa) fail(404, 'Pessoa não encontrada.');
  if (!ROLES.includes(pessoa.papel)) fail(400, 'Função inválida.');
  const codigo = newInviteCode(), expires = vence(deps);
  try {
    await deps.repo.createAccess({ hotelId: s.hotel_id, personId: pessoa.id, login, role: pessoa.papel, inviteHash: inviteHash(codigo), expires });
  } catch (e) {
    if (e.code === '23505') fail(409, 'Este login já está em uso ou esta pessoa já tem acesso.');
    throw e;
  }
  return json(201, { codigo, expira: expires.toISOString() });
}

async function novoCodigo(req, deps) {
  const s = await auth(req, deps, ['gerente']);
  const b = await readJson(req, 10_000);
  if (b.person_id === s.person_id) fail(400, 'Para trocar a sua senha, use a opção Alterar senha.');
  const login = b.login ? normalizeLogin(b.login) : null;
  if (b.login && !login) fail(400, 'Informe um e-mail ou um celular com DDD.');
  const codigo = newInviteCode(), expires = vence(deps);
  let r;
  try { r = await deps.repo.setInvite(s.hotel_id, String(b.person_id || ''), inviteHash(codigo), expires, login); }
  catch (e) { if (e.code === '23505') fail(409, 'Este login já está em uso.'); throw e; }
  if (!r) fail(404, 'Esta pessoa ainda não tem acesso.');
  return json(200, { codigo, expira: expires.toISOString() });
}

async function aceitarAcesso(req, deps) {
  const b = await readJson(req, 10_000);
  const ip = clientIp(req);
  await limite(deps.repo, { kind: 'invite', ip });
  if (!validSenha(b.senha)) fail(400, 'A senha precisa ter de 8 a 128 caracteres.');
  const u = await deps.repo.acceptInvite(inviteHash(b.codigo), await hashPassword(b.senha));
  await deps.repo.recordAttempt({ kind: 'invite', ip, ok: !!u });
  if (!u) fail(400, 'Código inválido ou vencido. Peça um novo ao gerente.');
  const s = await deps.repo.getSession(u.id);
  await deps.repo.touchLogin(s.id);
  return json(200, { user: userOut(s), hotel: hotelOut(s), plano: planoDe(s, deps.now()) }, cookieHeaders(deps, issue(deps, s)));
}

/* ---------- dados do hotel ---------- */

async function ver(req, deps) {
  const s = await auth(req, deps);
  return json(200, { ver: await deps.repo.getVer(s.hotel_id) });
}

const TERMOS_VERSAO = '2026-12';
const desdeDe = (v) => { if (v === null || v === undefined || v === '') return -1; const n = Number(v); return Number.isFinite(n) ? n : -1; };

// Resposta ao aparelho: documento inteiro na primeira carga, depois só o que mudou.
function resposta(doc, ver, desde, s) {
  const f = filtrarLeitura(documento(doc), s.role, s.person_id);
  return { ver, db: desde >= 0 ? recorte(f, desde) : f };
}

async function lerDb(req, deps) {
  const s = await auth(req, deps);
  const desde = desdeDe(new URL(req.url).searchParams.get('desde'));
  const r = await deps.repo.getDoc(s.hotel_id);
  return json(200, resposta(r.doc, r.ver, desde, s));
}

async function sincronizar(req, deps) {
  const s = await auth(req, deps);
  const b = await readJson(req);
  if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.mudancas !== 'object' || b.mudancas === null) fail(400, 'Dados inválidos.');
  const desde = desdeDe(b.desde), plano = planoDe(s, deps.now());
  if (plano.status === 'pendente') fail(402, 'Confirme o seu e-mail para começar a usar o aplicativo.', 'email_pendente');
  if (plano.status === 'vencida') fail(402, 'O plano do hotel está vencido. Renove para continuar enviando alterações.', 'plano_vencido');
  const ativos = (l) => (Array.isArray(l) ? l : []).filter((x) => x.ativo !== false).length;
  const out = await deps.repo.tx(async (c) => {
    const cur = await deps.repo.lockDoc(c, s.hotel_id);
    const doc = documento(cur.doc);
    const versao = cur.ver + 1;
    const antes = { quartos: ativos(cur.doc.quartos), pessoas: ativos(cur.doc.pessoas) };
    const r = aplicarMudancas(doc, b.mudancas, s.role, versao);
    if (r.mudou) {
      // Limites do plano valem no servidor, não só na tela.
      if (ativos(doc.quartos) > plano.limites.quartos && ativos(doc.quartos) > antes.quartos) fail(402, 'Limite de quartos do plano atingido.', 'limite');
      if (ativos(doc.pessoas) > plano.limites.func && ativos(doc.pessoas) > antes.pessoas) fail(402, 'Limite de pessoas do plano atingido.', 'limite');
    }
    if (typeof b.seq === 'number' && b.seq > (doc.seq || 1)) { doc.seq = Math.floor(b.seq); r.mudou = true; }
    if (!r.mudou) return { ver: cur.ver, doc };
    await deps.repo.saveDoc(c, s.hotel_id, doc);
    if (r.pessoas && s.role === 'gerente') {
      const gerentes = await deps.repo.reconcileUsers(c, s.hotel_id, doc.pessoas, ROLES);
      if (gerentes < 1) fail(409, 'O hotel precisa ter pelo menos um gerente ativo.');
    }
    return { ver: versao, doc };
  });
  return json(200, resposta(out.doc, out.ver, desde, s));
}

/* ---------- convidado (link de um único chamado, sem login) ---------- */

const str = (v, max) => String(v ?? '').slice(0, max);
const dataUrl = (v, max) => (typeof v === 'string' && v.startsWith('data:') && v.length <= max ? v : null);
const chaveMsg = (m) => `${m.t}|${m.de}|${m.txt}`;
const chaveHist = (h) => `${h.t}|${h.txt}`;
const HIST_OK = [/^Convidado /, /^Iniciou o serviço$/, /^Concluiu: /];

function tokenOk(t) { return typeof t === 'string' && /^[a-z0-9]{12,40}$/.test(t); }

async function guestLimit(deps, req) {
  const ip = clientIp(req);
  if ((await deps.repo.countFailures({ kind: 'invite', ip, minutes: 15 })) >= 30) fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
  return ip;
}

function reduzido(doc, chamado) {
  const d = vazio();
  d.hotel = { nome: (doc.hotel && doc.hotel.nome) || '' };
  d.chamados = [chamado];
  d.regras = doc.regras || [];
  return d;
}

async function lerConvite(req, deps) {
  const token = new URL(req.url).searchParams.get('token');
  const ip = await guestLimit(deps, req);
  const r = tokenOk(token) ? await deps.repo.findByGuestToken(null, token, false) : null;
  const c = r && r.doc.chamados.find((x) => x.convite && x.convite.token === token);
  await deps.repo.recordAttempt({ kind: 'invite', ip, ok: !!c });
  if (!c) fail(404, 'Link inválido. Fale com o hotel.');
  return json(200, { db: reduzido(r.doc, c) });
}

function aplicarConvidado(cur, inc, token, agora) {
  const v = cur.convite, iv = (inc && inc.convite) || {}, g = 'g' + token.slice(0, 6);
  const nxt = structuredClone(cur), nv = nxt.convite;
  let mudou = false;
  if (v.fase === 'visualizacao' && new Date(v.validade) >= agora) {
    if (!v.interesse && ['sim', 'condicoes', 'nao'].includes(iv.interesse)) {
      nv.interesse = iv.interesse;
      nv.cond = iv.interesse === 'condicoes' ? { hora: str(iv.cond && iv.cond.hora, 5), valor: str(iv.cond && iv.cond.valor, 20) } : null;
      mudou = true;
    }
    if (!v.pergunta && iv.pergunta) { nv.pergunta = str(iv.pergunta, 300); mudou = true; }
  } else if (v.fase === 'liberado') {
    if (cur.status === 'aceito' && inc.status === 'andamento') { nxt.status = 'andamento'; mudou = true; }
    else if (cur.status === 'andamento' && inc.status === 'aprovacao') {
      const r = iv.resultado || {};
      nxt.status = 'aprovacao';
      nv.resultado = { valor: str(r.valor, 20), material: str(r.material, 300), nota: dataUrl(r.nota, 2e6), notaNome: str(r.notaNome, 120), foto: dataUrl(r.foto, 1.5e6), limpo: !!r.limpo };
      if (r.semFoto) nv.resultado.semFoto = str(r.semFoto, 200);
      mudou = true;
    }
    if (v.nivel !== 'executar' && Array.isArray(inc.msgs)) {
      const tem = new Set((cur.msgs || []).map(chaveMsg));
      inc.msgs.filter((m) => m && m.de === g && !tem.has(chaveMsg(m))).slice(0, 20)
        .forEach((m) => { nxt.msgs.push({ de: g, txt: str(m.txt, 500), t: agora.toISOString() }); mudou = true; });
    }
  } else return null;
  if (Array.isArray(inc.hist)) {
    const tem = new Set((cur.hist || []).map(chaveHist));
    inc.hist.filter((h) => h && (h.quem === null || h.quem === g) && HIST_OK.some((re) => re.test(String(h.txt))) && !tem.has(chaveHist(h))).slice(0, 10)
      .forEach((h) => { nxt.hist.push({ t: agora.toISOString(), txt: str(h.txt, 300), quem: h.quem }); mudou = true; });
  }
  if (!mudou) return null;
  nxt.u = Math.max((cur.u || 0) + 1, agora.getTime());
  return nxt;
}

async function gravarConvite(req, deps) {
  const b = await readJson(req, 4 * 1024 * 1024);
  const ip = await guestLimit(deps, req);
  if (!tokenOk(b.token) || !b.chamado || typeof b.chamado !== 'object') fail(400, 'Dados inválidos.');
  const res = await deps.repo.tx(async (c) => {
    const r = await deps.repo.findByGuestToken(c, b.token, true);
    const i = r ? r.doc.chamados.findIndex((x) => x.convite && x.convite.token === b.token) : -1;
    if (i < 0) return null;
    const nxt = aplicarConvidado(r.doc.chamados[i], b.chamado, b.token, new Date(deps.now()));
    if (nxt) { nxt.sv = r.ver + 1; r.doc.chamados[i] = nxt; await deps.repo.saveDoc(c, r.hotel_id, r.doc); }
    return { doc: r.doc, chamado: r.doc.chamados[i] };
  });
  await deps.repo.recordAttempt({ kind: 'invite', ip, ok: !!res });
  if (!res) fail(404, 'Link inválido. Fale com o hotel.');
  return json(200, { db: reduzido(res.doc, res.chamado) });
}

/* ---------- roteador ---------- */

const ROTAS = {
  'POST /api/hotel': registrarHotel,
  'POST /api/login': entrar,
  'POST /api/confirmar': confirmarEmail,
  'POST /api/reenviar': reenviarLink,
  'POST /api/email': corrigirEmail,
  'POST /api/esqueci': esqueciSenha,
  'POST /api/redefinir': redefinirSenha,
  'POST /api/logout': sair,
  'GET /api/me': eu,
  'POST /api/senha': trocarSenha,
  'GET /api/ver': ver,
  'GET /api/db': lerDb,
  'POST /api/sync': sincronizar,
  'GET /api/acessos': listarAcessos,
  'POST /api/acessos': criarAcesso,
  'POST /api/acessos/novo-codigo': novoCodigo,
  'POST /api/aceitar-acesso': aceitarAcesso,
  'GET /api/convite': lerConvite,
  'POST /api/convite': gravarConvite,
  'GET /api/plano': planoAtual,
  'POST /api/checkout': checkout,
  'POST /api/mp-webhook': webhook,
  'POST /api/foto': enviarFoto,
  'GET /api/exportar': exportar,
};

export async function handle(req, deps) {
  const url = new URL(req.url);
  const fn = req.method === 'GET' && url.pathname.startsWith('/api/foto/') ? lerFoto : ROTAS[`${req.method} ${url.pathname}`];
  if (!fn) return json(404, { error: 'Não encontrado.' });
  try {
    if (req.method === 'POST' && !originOk(req)) fail(403, 'Pedido de origem não permitida.');
    return await fn(req, deps);
  } catch (e) {
    if (e instanceof HttpError || e.status) return json(e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) });
    console.error('erro', req.method, url.pathname, e && e.message);
    return json(500, { error: 'Erro no servidor. Tente de novo.' });
  }
}
