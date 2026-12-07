// Todo o SQL fica aqui. Consultas sempre parametrizadas.
import { PLANOS } from '../../config/planos.js';
import { addMonths, assinaturaDoc } from './plans.js';

export function makeRepo(getPool) {
  const pool = () => getPool();
  const q = (c, text, params) => (c || pool()).query(text, params);

  async function tx(fn) {
    const c = await pool().connect();
    try {
      await c.query('begin');
      const r = await fn(c);
      await c.query('commit');
      return r;
    } catch (e) {
      try { await c.query('rollback'); } catch { /* conexão já caiu */ }
      throw e;
    } finally { c.release(); }
  }

  return {
    tx,

    async createHotel({ nome, login, canon, passHash, doc, trialEnd, termsVersion }) {
      return tx(async (c) => {
        const h = (await q(c, 'insert into hotels (nome, trial_end, terms_accepted_at, terms_version) values ($1, $2, now(), $3) returning id', [nome, trialEnd, termsVersion])).rows[0];
        const u = (await q(c, "insert into users (hotel_id, person_id, login, email_canon, role, pass_hash) values ($1, 'p1', $2, $3, 'gerente', $4) returning id", [h.id, login, canon || null, passHash])).rows[0];
        await q(c, 'insert into hotel_data (hotel_id, doc) values ($1, $2::jsonb)', [h.id, JSON.stringify(doc)]);
        return { hotelId: h.id, userId: u.id };
      });
    },

    async getUserByLogin(login) {
      return (await q(null, 'select id, hotel_id, active, pass_hash, (email_confirmed_at is not null) as confirmado from users where login = $1', [login])).rows[0] || null;
    },

    async getSession(userId) {
      return (await q(null,
        `select u.id, u.hotel_id, u.person_id, u.login, u.role, u.active, u.token_version, (u.email_confirmed_at is not null) as confirmado, h.nome as hotel_nome, h.suspended, h.trial_end, h.plan_tier, h.plan_period, h.period_end
           from users u join hotels h on h.id = u.hotel_id where u.id = $1`, [userId])).rows[0] || null;
    },

    async touchLogin(userId) { await q(null, 'update users set last_login = now() where id = $1', [userId]); },

    async getVer(hotelId) {
      const r = (await q(null, 'select ver from hotel_data where hotel_id = $1', [hotelId])).rows[0];
      return r ? r.ver : null;
    },

    async getDoc(hotelId) {
      return (await q(null, 'select doc, ver from hotel_data where hotel_id = $1', [hotelId])).rows[0] || null;
    },

    // Dentro de uma transação: trava o documento do hotel para a junção.
    async lockDoc(c, hotelId) {
      return (await q(c, 'select doc, ver from hotel_data where hotel_id = $1 for update', [hotelId])).rows[0];
    },
    async saveDoc(c, hotelId, doc) {
      return (await q(c, 'update hotel_data set doc = $2::jsonb, ver = ver + 1, updated_at = now() where hotel_id = $1 returning ver', [hotelId, JSON.stringify(doc)])).rows[0].ver;
    },

    // O papel e a situação das pessoas vêm do documento (gravado só pelo gerente).
    async reconcileUsers(c, hotelId, pessoas, roles) {
      for (const p of pessoas) {
        if (!roles.includes(p.papel)) continue;
        const ativo = p.ativo !== false;
        await q(c,
          `update users set role = $3, active = $4,
                  token_version = token_version + (case when role <> $3 or active <> $4 then 1 else 0 end)
            where hotel_id = $1 and person_id = $2`, [hotelId, p.id, p.papel, ativo]);
      }
      const n = (await q(c, "select count(*)::int as n from users where hotel_id = $1 and role = 'gerente' and active", [hotelId])).rows[0].n;
      return n;
    },

    async listUsers(hotelId) {
      return (await q(null,
        `select person_id, login, role, active, (pass_hash is not null) as tem_senha,
                (invite_hash is not null and invite_expires > now()) as convite_valido
           from users where hotel_id = $1`, [hotelId])).rows;
    },

    async createAccess({ hotelId, personId, login, role, inviteHash, expires }) {
      return (await q(null,
        `insert into users (hotel_id, person_id, login, role, invite_hash, invite_expires)
         values ($1, $2, $3, $4, $5, $6) returning id`, [hotelId, personId, login, role, inviteHash, expires])).rows[0];
    },

    async setInvite(hotelId, personId, inviteHash, expires, login) {
      return (await q(null,
        `update users set invite_hash = $3, invite_expires = $4, pass_hash = null, token_version = token_version + 1,
                login = coalesce($5, login)
          where hotel_id = $1 and person_id = $2 returning id`, [hotelId, personId, inviteHash, expires, login || null])).rows[0] || null;
    },

    async acceptInvite(inviteHash, passHash) {
      return (await q(null,
        `update users set pass_hash = $2, invite_hash = null, invite_expires = null, token_version = token_version + 1, email_confirmed_at = coalesce(email_confirmed_at, now())
          where invite_hash = $1 and invite_expires > now() and active returning id`, [inviteHash, passHash])).rows[0] || null;
    },

    async setPassword(userId, passHash) {
      return (await q(null, 'update users set pass_hash = $2, token_version = token_version + 1 where id = $1 returning token_version', [userId, passHash])).rows[0];
    },

    async getPassHash(userId) {
      const r = (await q(null, 'select pass_hash from users where id = $1', [userId])).rows[0];
      return r ? r.pass_hash : null;
    },

    async recordAttempt({ kind, login, ip, ok }) {
      await q(null, 'insert into login_attempts (kind, login, ip, ok) values ($1, $2, $3, $4)', [kind, login || null, ip || null, ok]);
      if (Math.random() < 0.02) await q(null, "delete from login_attempts where at < now() - interval '2 days'");
    },

    async countFailures({ kind, ip, login, minutes }) {
      const where = ['kind = $1', 'ok = false', "at > now() - make_interval(mins => $2)"];
      const params = [kind, minutes];
      if (ip) { params.push(ip); where.push(`ip = $${params.length}`); }
      if (login) { params.push(login); where.push(`login = $${params.length}`); }
      return (await q(null, `select count(*)::int as n from login_attempts where ${where.join(' and ')}`, params)).rows[0].n;
    },
    async countRegistrations(ip, minutes) {
      return (await q(null, "select count(*)::int as n from login_attempts where kind = 'register' and ip = $1 and at > now() - make_interval(mins => $2)", [ip, minutes])).rows[0].n;
    },

    // ---- Etapa 4: e-mail ----
    async countRecent({ kind, ip, login, minutes }) {
      const where = ['kind = $1', "at > now() - make_interval(mins => $2)"], params = [kind, minutes];
      if (ip) { params.push(ip); where.push(`ip = $${params.length}`); }
      if (login) { params.push(login); where.push(`login = $${params.length}`); }
      return (await q(null, `select count(*)::int as n from login_attempts where ${where.join(' and ')}`, params)).rows[0].n;
    },

    async emailEmUso(login, canon) {
      return (await q(null,
        `select u.id, u.hotel_id, u.role, (u.email_confirmed_at is null) as pendente from users u
          where u.login = $1 or u.login = $2 or u.email_canon = $2 limit 1`, [login, canon])).rows[0] || null;
    },

    // Só apaga hotel que nunca confirmou o e-mail (nunca começou o teste nem pagou).
    async apagarHotelPendente(hotelId) {
      await q(null,
        `delete from hotels h where h.id = $1 and h.trial_end is null and h.period_end is null
            and not exists (select 1 from users u where u.hotel_id = h.id and u.email_confirmed_at is not null)`, [hotelId]);
    },
    async limparPendentes(dias) {
      await q(null,
        `delete from hotels h where h.trial_end is null and h.period_end is null and h.created_at < now() - make_interval(days => $1)
            and not exists (select 1 from users u where u.hotel_id = h.id and u.email_confirmed_at is not null)`, [dias]);
    },

    // Cria o link (guarda só o hash) e invalida os anteriores do mesmo tipo.
    async createEmailToken({ userId, kind, hash, expires }) {
      return tx(async (c) => {
        await q(c, 'update email_tokens set used_at = now() where user_id = $1 and kind = $2 and used_at is null', [userId, kind]);
        await q(c, 'insert into email_tokens (user_id, kind, token_hash, expires_at) values ($1, $2, $3, $4)', [userId, kind, hash, expires]);
      });
    },

    async userEmailInfo(userId) {
      return (await q(null, 'select id, login, role, (email_confirmed_at is not null) as confirmado from users where id = $1', [userId])).rows[0] || null;
    },

    // Corrigir o e-mail digitado errado, só enquanto a conta não foi confirmada.
    async mudarEmail(userId, login, canon) {
      return (await q(null, 'update users set login = $2, email_canon = $3 where id = $1 and email_confirmed_at is null returning id', [userId, login, canon])).rows[0] || null;
    },

    // Confirma o e-mail e só agora começa o teste grátis (também reescreve o registro de plano do documento).
    async confirmarEmail(hash, agora, testeDias) {
      return tx(async (c) => {
        const t = (await q(c,
          `select t.id, t.user_id, u.hotel_id from email_tokens t join users u on u.id = t.user_id
            where t.token_hash = $1 and t.kind = 'confirmar' and t.used_at is null and t.expires_at > $2 for update of t`, [hash, agora])).rows[0];
        if (!t) return null;
        await q(c, 'update email_tokens set used_at = now() where id = $1', [t.id]);
        await q(c, 'update users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [t.user_id]);
        const h = (await q(c, 'select * from hotels where id = $1 for update', [t.hotel_id])).rows[0];
        if (!h.trial_end && !h.period_end) {
          const fim = new Date(+agora + testeDias * 864e5);
          await q(c, 'update hotels set trial_end = $2 where id = $1', [h.id, fim]);
          const d = (await q(c, 'select doc, ver from hotel_data where hotel_id = $1 for update', [h.id])).rows[0];
          const ass = assinaturaDoc({ ...h, trial_end: fim, confirmado: true }, agora);
          ass.sv = d.ver + 1;
          d.doc.assinatura = [ass];
          await q(c, 'update hotel_data set doc = $2::jsonb, ver = ver + 1, updated_at = now() where hotel_id = $1', [h.id, JSON.stringify(d.doc)]);
        }
        return { userId: t.user_id };
      });
    },

    async redefinirSenha(hash, agora, passHash) {
      return tx(async (c) => {
        const t = (await q(c,
          `select t.id, t.user_id from email_tokens t join users u on u.id = t.user_id
            where t.token_hash = $1 and t.kind = 'redefinir' and t.used_at is null and t.expires_at > $2 and u.active for update of t`, [hash, agora])).rows[0];
        if (!t) return null;
        await q(c, 'update email_tokens set used_at = now() where user_id = $1 and used_at is null', [t.user_id]);
        await q(c, 'update users set pass_hash = $2, token_version = token_version + 1 where id = $1', [t.user_id, passHash]);
        return { userId: t.user_id };
      });
    },

    async createOrder({ hotelId, tier, period, amount }) {
      return (await q(null, 'insert into orders (hotel_id, plan_tier, plan_period, amount) values ($1, $2, $3, $4) returning id', [hotelId, tier, period, amount])).rows[0].id;
    },
    async getOrder(id) {
      return (await q(null, 'select id, hotel_id, plan_tier, plan_period, amount::float8 as amount from orders where id = $1', [id])).rows[0] || null;
    },

    // Registra o pagamento e libera (ou desfaz) o plano numa transação só. Repetir o aviso não repete a liberação.
    async recordPayment({ mpId, orderId, hotelId, amount, status, raw, now }) {
      return tx(async (c) => {
        await q(c,
          `insert into payments (mp_payment_id, hotel_id, order_id, amount, status, raw) values ($1, $2, $3, $4, $5, $6::jsonb)
           on conflict (mp_payment_id) do update set status = excluded.status, raw = excluded.raw`,
          [mpId, hotelId, orderId, amount, status, JSON.stringify(raw || {})]);
        const p = (await q(c, 'select * from payments where mp_payment_id = $1 for update', [mpId])).rows[0];
        const h = (await q(c, 'select * from hotels where id = $1 for update', [hotelId])).rows[0];
        let acao = 'nada';
        if (status === 'approved' && !p.granted_at) {
          const o = (await q(c, 'select plan_tier, plan_period from orders where id = $1', [orderId])).rows[0];
          const base = h.period_end && +new Date(h.period_end) > now ? new Date(h.period_end) : new Date(now);
          const fim = addMonths(base, PLANOS.periodos[o.plan_period].meses);
          await q(c, 'update hotels set plan_tier = $2, plan_period = $3, period_end = $4 where id = $1', [hotelId, o.plan_tier, o.plan_period, fim]);
          await q(c, 'update payments set granted_at = now(), prev_tier = $2, prev_period = $3, prev_end = $4 where mp_payment_id = $1', [mpId, h.plan_tier, h.plan_period, h.period_end]);
          await q(c, 'update orders set paid_at = now() where id = $1', [orderId]);
          acao = 'liberado';
        } else if (['refunded', 'charged_back', 'cancelled'].includes(status) && p.granted_at && !p.revoked_at) {
          await q(c, 'update hotels set plan_tier = $2, plan_period = $3, period_end = $4 where id = $1', [hotelId, p.prev_tier, p.prev_period, p.prev_end]);
          await q(c, 'update payments set revoked_at = now() where mp_payment_id = $1', [mpId]);
          acao = 'revogado';
        }
        if (acao !== 'nada') {
          const h2 = (await q(c, 'select * from hotels where id = $1', [hotelId])).rows[0];
          const pags = (await q(c, 'select created_at, amount::float8 as amount from payments where hotel_id = $1 and granted_at is not null and revoked_at is null order by created_at', [hotelId]))
            .rows.map((r) => ({ data: r.created_at.toISOString().slice(0, 10), valor: r.amount }));
          const d = (await q(c, 'select doc, ver from hotel_data where hotel_id = $1 for update', [hotelId])).rows[0];
          const ass = assinaturaDoc(h2, now, pags);
          ass.sv = d.ver + 1;
          d.doc.assinatura = [ass];
          await q(c, 'update hotel_data set doc = $2::jsonb, ver = ver + 1, updated_at = now() where hotel_id = $1', [hotelId, JSON.stringify(d.doc)]);
        }
        return acao;
      });
    },

    // Convidado: acha o hotel pelo código do link.
    async findByGuestToken(c, token, lock) {
      return (await q(c,
        `select hotel_id, doc, ver from hotel_data where doc->'chamados' @> $1::jsonb ${lock ? 'for update' : ''}`,
        [JSON.stringify([{ convite: { token } }])])).rows[0] || null;
    },
  };
}
