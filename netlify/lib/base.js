import { json, readJson, clientIp, parseCookies, COOKIE, sessionCookie, clearCookie } from './http.js';
import { signToken, verifyToken } from './security.js';
import { planoDe } from './plans.js';

export const SESSAO_SEGUNDOS = 30 * 24 * 3600;
export const CONVITE_DIAS = 7;

export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const fail = (status, message, code) => { throw new HttpError(status, message, code); };

export const clean = (v, max) => String(v ?? '').trim().slice(0, max);
export const validSenha = (s) => typeof s === 'string' && s.length >= 8 && s.length <= 128;

export function cookieHeaders(deps, token) {
  return { 'set-cookie': token ? sessionCookie(token, deps.secure(), SESSAO_SEGUNDOS) : clearCookie(deps.secure()) };
}
export const issue = (deps, s) => signToken({ sub: s.id, tv: s.token_version }, deps.secret(), SESSAO_SEGUNDOS, deps.now());

export const userOut = (s) => ({ id: s.id, person_id: s.person_id, role: s.role, login: s.login, email_confirmado: s.confirmado !== false });
export const hotelOut = (s) => ({ id: s.hotel_id, nome: s.hotel_nome });

export async function auth(req, deps, roles) {
  const claims = verifyToken(parseCookies(req)[COOKIE], deps.secret(), deps.now());
  if (!claims) fail(401, 'Entre para continuar.');
  const s = await deps.repo.getSession(claims.sub);
  if (!s || s.token_version !== claims.tv) fail(401, 'Sua sessão terminou. Entre de novo.');
  if (!s.active || s.suspended) fail(403, 'Este acesso está suspenso. Fale com o gerente do hotel.', 'suspended');
  if (roles && !roles.includes(s.role)) fail(403, 'Você não tem permissão para isso.');
  return s;
}

export async function limite(repo, { kind, ip, login }) {
  const porIp = await repo.countFailures({ kind, ip, minutes: 15 });
  const porIpLogin = login ? await repo.countFailures({ kind, ip, login, minutes: 15 }) : 0;
  const global = login ? await repo.countFailures({ kind, login, minutes: 15 }) : 0;
  if (porIp >= 20 || porIpLogin >= 5 || global >= 30) fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
}

