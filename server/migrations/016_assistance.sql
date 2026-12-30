-- Service d'assistance : une discussion entre chaque utilisateur et l'équipe.
create table support_messages(
  id bigint generated always as identity primary key, user_id bigint not null references users,
  from_team boolean not null, body text not null, photo_url text, read_at timestamptz,
  created_at timestamptz not null default now());
create index on support_messages(user_id, id);
alter table support_messages enable row level security;
