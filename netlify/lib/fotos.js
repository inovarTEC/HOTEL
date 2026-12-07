import { randomBytes } from 'node:crypto';
import { json } from './http.js';
import { fail, auth } from './base.js';
import { planoDe } from './plans.js';

const MAX = 1_500_000;

function tipoDe(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Foto guardada fora do documento. A chave começa pelo hotel, então um hotel nunca alcança a foto de outro.
export async function enviarFoto(req, deps) {
  const s = await auth(req, deps);
  if (planoDe(s, deps.now()).status === 'pendente') fail(402, 'Confirme o seu e-mail para enviar fotos.', 'email_pendente');
  if ((+req.headers.get('content-length') || 0) > MAX) fail(413, 'Foto grande demais.');
  const bytes = Buffer.from(await req.arrayBuffer());
  if (!bytes.length || bytes.length > MAX) fail(413, 'Foto grande demais.');
  const tipo = tipoDe(bytes);
  if (!tipo) fail(400, 'Formato de imagem não aceito.');
  const id = randomBytes(16).toString('hex');
  await deps.fotos.put(`${s.hotel_id}/${id}`, bytes, tipo);
  return json(201, { url: `/api/foto/${id}` });
}

export async function lerFoto(req, deps) {
  const s = await auth(req, deps);
  const id = new URL(req.url).pathname.split('/').pop();
  if (!/^[a-f0-9]{32}$/.test(id)) fail(404, 'Foto não encontrada.');
  const f = await deps.fotos.get(`${s.hotel_id}/${id}`);
  if (!f) fail(404, 'Foto não encontrada.');
  return new Response(f.bytes, { status: 200, headers: {
    'content-type': f.type, 'cache-control': 'private, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'",
  } });
}

// Cópia completa dos dados do hotel (só o gerente). As fotos continuam nos links do arquivo.
export async function exportar(req, deps) {
  const s = await auth(req, deps, ['gerente']);
  const r = await deps.repo.getDoc(s.hotel_id);
  const dia = new Date(deps.now()).toISOString().slice(0, 10);
  const slug = String(s.hotel_nome).normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'hotel';
  const corpo = JSON.stringify({ exportado_em: new Date(deps.now()).toISOString(), hotel: { nome: s.hotel_nome }, versao: r.ver, dados: r.doc }, null, 1);
  return new Response(corpo, { status: 200, headers: {
    'content-type': 'application/json; charset=utf-8',
    'content-disposition': `attachment; filename="hotel-task-${slug}-${dia}.json"`, 'cache-control': 'no-store',
  } });
}
