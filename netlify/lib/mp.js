// Mercado Pago: preferência de pagamento, consulta do pagamento e assinatura do aviso.
import { createHmac, timingSafeEqual } from 'node:crypto';

const API = 'https://api.mercadopago.com';

async function chamar(token, method, path, body) {
  const r = await fetch(API + path, {
    method, signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('Mercado Pago recusou o pedido.'), { status: 502, detalhe: j && j.message });
  return j;
}

export function makeMp(getToken) {
  return {
    async createPreference({ titulo, valor, pedido, email, site }) {
      const j = await chamar(getToken(), 'POST', '/checkout/preferences', {
        items: [{ title: titulo, quantity: 1, unit_price: valor, currency_id: 'BRL' }],
        external_reference: `order:${pedido}`,
        notification_url: `${site}/api/mp-webhook`,
        back_urls: { success: `${site}/?pagamento=ok`, pending: `${site}/?pagamento=pendente`, failure: `${site}/?pagamento=falhou` },
        auto_return: 'approved',
        ...(email ? { payer: { email } } : {}),
      });
      return j.init_point;
    },
    getPayment: (id) => chamar(getToken(), 'GET', `/v1/payments/${encodeURIComponent(id)}`),
  };
}

// Confere o cabeçalho x-signature ("ts=...,v1=...") do aviso.
export function verifySignature({ xSignature, xRequestId, dataId, secret }) {
  if (!xSignature || !secret) return false;
  const partes = Object.fromEntries(String(xSignature).split(',').map((p) => p.trim().split('=')));
  if (!partes.ts || !partes.v1) return false;
  const id = /^[a-z0-9]+$/i.test(String(dataId || '')) ? String(dataId).toLowerCase() : String(dataId || '');
  let manifesto = '';
  if (id) manifesto += `id:${id};`;
  if (xRequestId) manifesto += `request-id:${xRequestId};`;
  manifesto += `ts:${partes.ts};`;
  const esperado = Buffer.from(createHmac('sha256', secret).update(manifesto).digest('hex'));
  const recebido = Buffer.from(String(partes.v1));
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}
