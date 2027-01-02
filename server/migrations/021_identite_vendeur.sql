-- Dossier d'identité des vendeurs. Jamais servi par /api/media : lecture réservée à l'administration, et journalisée.
create table seller_identity(
  user_id bigint primary key references users, full_name text not null, consent_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create table identity_files(
  user_id bigint not null references users, kind text not null check (kind in ('id_card','pi_menu','pi_kyc')),
  mime text not null, bytes bytea not null, created_at timestamptz not null default now(), primary key(user_id, kind));
alter table seller_identity enable row level security;
alter table identity_files enable row level security;
