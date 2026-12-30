-- Zones desservies par chaque boutique : [{country, city, fee, delay}]. Ville vide = tout le pays.
alter table stores add column delivery_zones jsonb not null default '[]';
