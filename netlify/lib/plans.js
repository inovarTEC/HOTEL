// Regras puras de plano: o status vem sempre da data, sem robô agendado.
import { PLANOS } from '../../config/planos.js';

const DIA = 864e5;

export function addMonths(data, n) {
  const d = new Date(data), dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const ult = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ult));
  return d;
}

export const nivelValido = (t) => Object.prototype.hasOwnProperty.call(PLANOS.niveis, t);
export const periodoValido = (p) => Object.prototype.hasOwnProperty.call(PLANOS.periodos, p);
export const precoDe = (tier, periodo) => (nivelValido(tier) && periodoValido(periodo) ? PLANOS.niveis[tier].precos[periodo] : null);

// pendente (e-mail ainda não confirmado) | teste | ativa | carencia | vencida
export function statusDe(h, agora, cfg = PLANOS) {
  const t = +agora;
  if (h.period_end) {
    const fim = +new Date(h.period_end);
    if (t <= fim) return 'ativa';
    return t <= fim + cfg.carenciaDias * DIA ? 'carencia' : 'vencida';
  }
  if (!h.trial_end && h.confirmado === false) return 'pendente';
  return h.trial_end && t <= +new Date(h.trial_end) ? 'teste' : 'vencida';
}

export const nivelDe = (h, status, cfg = PLANOS) => (status === 'teste' ? cfg.testeNivel : h.plan_tier || cfg.testeNivel);
export const limitesDe = (nivel, cfg = PLANOS) => ({ quartos: cfg.niveis[nivel].quartos, func: cfg.niveis[nivel].func });

export function planoDe(h, agora, cfg = PLANOS) {
  const status = statusDe(h, agora, cfg), nivel = nivelDe(h, status, cfg);
  const fim = h.period_end || (status === 'teste' ? h.trial_end : null);
  return {
    status, nivel, periodo: h.plan_period || null,
    fim: fim ? new Date(fim).toISOString() : null,
    dias: fim ? Math.ceil((+new Date(fim) - +agora) / DIA) : null,
    limites: limitesDe(nivel, cfg),
  };
}

// Registro `assinatura` que o aplicativo mostra. Só o servidor grava.
export function assinaturaDoc(h, agora, pagamentos = []) {
  const p = planoDe(h, agora);
  return { id: 'plano', plano: p.nivel, ciclo: p.periodo || 'mensal', status: p.status, venc: p.fim ? p.fim.slice(0, 10) : '', pagamentos, u: 1 };
}
