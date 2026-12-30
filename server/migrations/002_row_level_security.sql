-- Sur Supabase, le schéma public est exposé par une API web : on la ferme.
-- RLS activée sans aucune politique ; le serveur, propriétaire des tables, n'est pas concerné.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
