// Envio de e-mail pelo Brevo (API v3, sem dependência). Variáveis na Netlify:
//   BREVO_API_KEY      chave da API do Brevo
//   BREVO_SENDER       e-mail remetente já verificado no Brevo
//   BREVO_SENDER_NAME  (opcional) nome do remetente, padrão "Hotel Task"
export const EMAILS_POR_DIA = 300;      // limite do plano grátis do Brevo
export const RESERVA_CONFIRMAR = 200;   // cadastros e reenvios páram aqui; o resto fica para recuperar senha
export const RESERVA_TOTAL = 280;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function makeEmail(env) {
  return {
    async enviar({ para, assunto, texto, html }) {
      const key = env('BREVO_API_KEY'), de = env('BREVO_SENDER');
      if (!key || !de) throw new Error('Brevo não configurado (BREVO_API_KEY e BREVO_SENDER).');
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: env('BREVO_SENDER_NAME') || 'Hotel Task', email: de }, to: [{ email: para }], subject: assunto, textContent: texto, htmlContent: html }),
      });
      if (!r.ok) throw new Error('Brevo respondeu ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200));
    },
  };
}

const caixa = (titulo, texto, link, botao) => ({
  html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#14213d"><h2>${esc(titulo)}</h2><p>${esc(texto)}</p><p><a href="${esc(link)}" style="display:inline-block;background:#0f2147;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${esc(botao)}</a></p><p style="font-size:13px;color:#555">Se o botão não abrir, copie este endereço no navegador:<br>${esc(link)}</p><p style="font-size:13px;color:#555">Se você não pediu isso, ignore este e-mail.</p></div>`,
  texto: `${titulo}\n\n${texto}\n\n${link}\n\nSe você não pediu isso, ignore este e-mail.`,
});

export const msgConfirmar = (link) => ({ assunto: 'Confirme seu e-mail no Hotel Task', ...caixa('Confirme seu e-mail', 'Toque no botão para confirmar seu e-mail e começar o teste grátis de 14 dias. O link vale por 24 horas.', link, 'Confirmar e-mail') });
export const msgRedefinir = (link) => ({ assunto: 'Nova senha do Hotel Task', ...caixa('Criar nova senha', 'Toque no botão para escolher uma nova senha. O link vale por 1 hora e só pode ser usado uma vez.', link, 'Escolher nova senha') });
