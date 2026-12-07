-- Etapa 4: confirmação de e-mail, recuperação de senha e limites de envio.
alter table users add column email_confirmed_at timestamptz;
alter table users add column email_canon text;
-- Quem já existe antes desta etapa conta como confirmado.
update users set email_confirmed_at = now();
create unique index users_email_canon_uq on users (email_canon) where email_canon is not null;

create table email_tokens (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('confirmar', 'redefinir')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_tokens_user_idx on email_tokens (user_id, kind);

alter table login_attempts drop constraint login_attempts_kind_check;
alter table login_attempts add constraint login_attempts_kind_check
  check (kind in ('login', 'register', 'invite', 'resend', 'reset', 'email'));
