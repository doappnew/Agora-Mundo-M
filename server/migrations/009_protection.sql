-- Charte acceptée, preuve d'envoi, dossier de litige et signalement d'acheteur.
alter table stores add column charter_version int;
alter table stores add column charter_accepted_at timestamptz;
alter table sub_orders add column shipping_proof text;
alter table reports drop constraint reports_kind_check;
alter table reports add constraint reports_kind_check check (kind in ('report','dispute','buyer'));
create table dispute_messages(
  id bigint generated always as identity primary key, report_id bigint not null references reports on delete cascade,
  user_id bigint not null references users, role text not null check (role in ('buyer','seller','admin')),
  body text not null, photo_url text, created_at timestamptz not null default now());
create index on dispute_messages(report_id, id);
alter table dispute_messages enable row level security;
