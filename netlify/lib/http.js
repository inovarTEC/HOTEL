export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export async function readJson(req, maxBytes = 5.5 * 1024 * 1024) {
  const len = +req.headers.get('content-length') || 0;
  if (len > maxBytes) throw Object.assign(new Error('Dados grandes demais.'), { status: 413 });
  const text = await req.text();
  if (text.length > maxBytes) throw Object.assign(new Error('Dados grandes demais.'), { status: 413 });
  try { return JSON.parse(text || '{}'); } catch { throw Object.assign(new Error('JSON inválido.'), { status: 400 }); }
}

export const clientIp = (req) =>
  req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'desconhecido';

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export const COOKIE = 'ht_sessao';
export const sessionCookie = (token, secure, maxAge) =>
  `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
export const clearCookie = (secure) => sessionCookie('', secure, 0);

// Pedidos que alteram dados só valem vindos do próprio site (defesa extra contra CSRF).
export function originOk(req) {
  const o = req.headers.get('origin');
  if (!o) return true;
  try {
    const host = new URL(o).host;
    return host === new URL(req.url).host || host === req.headers.get('host');
  } catch { return false; }
}
