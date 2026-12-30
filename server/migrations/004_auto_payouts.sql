-- Date du dernier changement de statut : sert à la confirmation automatique.
alter table sub_orders add column status_at timestamptz not null default now();
create function touch_status() returns trigger language plpgsql as
$$ begin if new.status is distinct from old.status then new.status_at := now(); end if; return new; end $$;
create trigger sub_orders_status_at before update on sub_orders for each row execute function touch_status();

-- Reversements automatiques (A2U). Le montant est réservé dans le registre dès la création.
create table a2u_payouts(
  id bigint generated always as identity primary key, store_id bigint not null references stores,
  amount numeric(20,7) not null check (amount > 0), pi_uid text not null,
  state text not null default 'reserved' check (state in ('reserved','submitted','done','cancelled')),
  pi_payment_id text unique, txid text unique, envelope text, to_address text, expires_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- Un seul envoi en cours à la fois (numéro de séquence de la blockchain).
create unique index a2u_single_flight on a2u_payouts((true)) where state in ('reserved','submitted');
alter table a2u_payouts enable row level security;
alter table payouts alter column admin_id drop not null;
