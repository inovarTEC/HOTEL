-- Etapa 3: plano do hotel, pedidos, pagamentos do Mercado Pago e aceite dos termos.
alter table hotels add column trial_end timestamptz;
alter table hotels add column plan_tier text;
alter table hotels add column plan_period text;
alter table hotels add column period_end timestamptz;
alter table hotels add column terms_accepted_at timestamptz;
alter table hotels add column terms_version text;
update hotels set trial_end = now() + interval '14 days';

create table orders (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references hotels(id) on delete cascade,
  plan_tier text not null,
  plan_period text not null,
  amount numeric(10,2) not null,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index orders_hotel_idx on orders (hotel_id);

create table payments (
  mp_payment_id text primary key,
  hotel_id uuid not null references hotels(id) on delete cascade,
  order_id uuid references orders(id),
  amount numeric(10,2) not null,
  status text not null,
  raw jsonb,
  granted_at timestamptz,
  revoked_at timestamptz,
  prev_tier text,
  prev_period text,
  prev_end timestamptz,
  created_at timestamptz not null default now()
);
create index payments_hotel_idx on payments (hotel_id);
