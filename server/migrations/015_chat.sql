-- Chat en direct : accusés de lecture, photos et présence en ligne.
alter table messages add column read_at timestamptz, add column photo_url text;
alter table users add column last_seen timestamptz;
update messages set read_at=now();
