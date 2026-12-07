import { scrypt, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';

const N = 16384, R = 8, P = 1, KEYLEN = 64;
const kdf = (pw, salt) => new Promise((res, rej) => scrypt(pw, salt, KEYLEN, { N, r: R, p: P }, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await kdf(String(pw), salt);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw, stored) {
  try {
    const [alg, n, r, p, salt, hash] = String(stored || '').split('$');
    if (alg !== 'scrypt' || +n !== N || +r !== R || +p !== P) return false;
    const want = Buffer.from(hash, 'base64');
    const got = await kdf(String(pw), Buffer.from(salt, 'base64'));
    return want.length === got.length && timingSafeEqual(want, got);
  } catch { return false; }
}

const b64u = (b) => Buffer.from(b).toString('base64url');
const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

export function signToken(payload, secret, ttlSeconds, nowMs = Date.now()) {
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET ausente ou curto');
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ ...payload, exp: Math.floor(nowMs / 1000) + ttlSeconds }));
  return `${head}.${body}.${sign(`${head}.${body}`, secret)}`;
}

export function verifyToken(token, secret, nowMs = Date.now()) {
  try {
    if (!secret || secret.length < 32) return null;
    const [h, b, s] = String(token || '').split('.');
    if (!h || !b || !s) return null;
    const want = Buffer.from(sign(`${h}.${b}`, secret));
    const got = Buffer.from(s);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    if (JSON.parse(Buffer.from(h, 'base64url').toString()).alg !== 'HS256') return null;
    const body = JSON.parse(Buffer.from(b, 'base64url').toString());
    return body.exp > Math.floor(nowMs / 1000) ? body : null;
  } catch { return null; }
}

export const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

// Código de acesso legível, sem 0/O/1/I. Formato XXXX-XXXX.
export function newInviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i] % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export const normalizeInvite = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const inviteHash = (c) => sha256('invite:' + normalizeInvite(c));

// Login = e-mail (minúsculo) ou celular só com dígitos (10 a 13).
export function normalizeLogin(v) {
  const s = String(v || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 160) return s;
  const d = s.replace(/\D/g, '');
  return d.length >= 10 && d.length <= 13 && /^[\d\s()+-]+$/.test(s) ? d : null;
}
export const isEmail = (s) => String(s).includes('@');

// ---- E-mail: domínio descartável, forma única (apelidos) e links de uso único ----
import { DESCARTAVEIS } from '../../config/descartaveis.js';
const BLOQUEADOS = new Set(DESCARTAVEIS);

export function descartavel(email) {
  const dom = String(email).split('@')[1] || '';
  return dom.split('.').some((_, i, a) => BLOQUEADOS.has(a.slice(i).join('.')));
}

// Forma única do e-mail: tira o "+apelido" e, no Gmail, os pontos. Evita várias contas com a mesma caixa.
const MAIS = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'proton.me', 'protonmail.com', 'pm.me', 'fastmail.com']);
export function emailCanon(email) {
  const [l, d0] = String(email).toLowerCase().split('@');
  let dom = d0 === 'googlemail.com' ? 'gmail.com' : d0, loc = l;
  if (MAIS.has(d0)) loc = loc.split('+')[0];
  if (dom === 'gmail.com') loc = loc.replace(/\./g, '');
  return `${loc}@${dom}`;
}

export const newEmailToken = () => randomBytes(32).toString('base64url');
export const emailTokenHash = (t) => sha256('email:' + String(t || ''));
