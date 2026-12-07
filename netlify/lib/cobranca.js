import { json, readJson } from './http.js';
import { fail, auth } from './base.js';
import { PLANOS } from '../../config/planos.js';
import { nivelValido, periodoValido, precoDe, planoDe } from './plans.js';
import { verifySignature } from './mp.js';

export async function planoAtual(req, deps) {
  const s = await auth(req, deps);
  return json(200, { plano: planoDe(s, deps.now()) });
}

// O preço nunca vem do aparelho: o servidor lê a tabela e grava o valor esperado no pedido.
export async function checkout(req, deps) {
  const s = await auth(req, deps, ['gerente']);
  const b = await readJson(req, 5_000);
  if (planoDe(s, deps.now()).status === 'pendente') fail(402, 'Confirme o seu e-mail antes de assinar.', 'email_pendente');
  if (!nivelValido(b.tier) || !periodoValido(b.period)) fail(400, 'Plano inválido.');
  if (!deps.env('MP_ACCESS_TOKEN')) fail(500, 'O pagamento ainda não está configurado.');
  const valor = precoDe(b.tier, b.period);
  const pedido = await deps.repo.createOrder({ hotelId: s.hotel_id, tier: b.tier, period: b.period, amount: valor });
  let url;
  try {
    url = await deps.mp.createPreference({
      titulo: `Hotel Task ${PLANOS.niveis[b.tier].nome} (${PLANOS.periodos[b.period].rotulo})`,
      valor, pedido, email: s.login.includes('@') ? s.login : undefined, site: deps.siteUrl(),
    });
  } catch (e) { console.error('checkout', e && e.message, e && e.detalhe); fail(502, 'Não foi possível abrir o pagamento. Tente de novo.'); }
  return json(200, { init_point: url, amount: valor });
}

// Aviso do Mercado Pago: confere a assinatura, consulta o pagamento na API e só então libera.
export async function webhook(req, deps) {
  const url = new URL(req.url);
  const dataId = url.searchParams.get('data.id') || url.searchParams.get('id');
  const tipo = url.searchParams.get('type') || url.searchParams.get('topic');
  const secret = deps.env('MP_WEBHOOK_SECRET');
  if (!secret) fail(500, 'Webhook não configurado.');
  if (!verifySignature({ xSignature: req.headers.get('x-signature'), xRequestId: req.headers.get('x-request-id'), dataId, secret })) fail(401, 'Assinatura inválida.');
  if (tipo !== 'payment' || !dataId) return json(200, { ok: 'ignorado' });
  const p = await deps.mp.getPayment(dataId);
  const m = /^order:([0-9a-f-]{36})$/.exec(String(p.external_reference || ''));
  const o = m ? await deps.repo.getOrder(m[1]) : null;
  if (!o) return json(200, { ok: 'ignorado' });
  if (p.currency_id !== 'BRL' || Number(p.transaction_amount) !== Number(o.amount)) {
    console.error('pagamento com valor ou moeda diferente do pedido', o.id);
    return json(200, { ok: 'ignorado' });
  }
  const resumo = { status: p.status, status_detail: p.status_detail, metodo: p.payment_method_id, aprovado_em: p.date_approved, valor: p.transaction_amount };
  const acao = await deps.repo.recordPayment({ mpId: String(p.id), orderId: o.id, hotelId: o.hotel_id, amount: o.amount, status: p.status, raw: resumo, now: deps.now() });
  return json(200, { ok: acao });
}
