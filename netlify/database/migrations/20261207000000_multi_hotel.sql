-- Etapa 1: vários hotéis isolados, usuários com perfil e login.
create table hotels (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 2 and 120),
  suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references hotels(id) on delete cascade,
  person_id text not null,
  login text not null,
  role text not null check (role in ('gerente','supervisor','funcionario','profissional','recepcao')),
  pass_hash text,
  invite_hash text,
  invite_expires timestamptz,
  active boolean not null default true,
  token_version integer not null default 0,
  created_at timestamptz not null default now(),
  last_login timestamptz
);
create unique index users_login_uq on users (login);
create unique index users_person_uq on users (hotel_id, person_id);
create index users_invite_idx on users (invite_hash) where invite_hash is not null;

create table hotel_data (
  hotel_id uuid primary key references hotels(id) on delete cascade,
  doc jsonb not null,
  ver integer not null default 1,
  updated_at timestamptz not null default now()
);

create table login_attempts (
  id bigserial primary key,
  kind text not null check (kind in ('login','register','invite')),
  login text,
  ip text,
  ok boolean not null,
  at timestamptz not null default now()
);
create index login_attempts_ip_idx on login_attempts (kind, ip, at);
create index login_attempts_login_idx on login_attempts (kind, login, at);
