-- Prix automatique : le vendeur fixe un montant en devise, le prix en Pi suit le marché.
-- auto_rate : valeur de 1 Pi dans cette devise au dernier calcul. auto_held : gelé après un saut anormal du cours.
alter table products
  add column auto_price boolean not null default false,
  add column auto_held boolean not null default false,
  add column fiat_currency text check (fiat_currency in ('xof','usd','eur')),
  add column fiat_price numeric(20,7) check (fiat_price > 0),
  add column fiat_promo numeric(20,7) check (fiat_promo > 0 and fiat_promo < fiat_price),
  add column auto_rate numeric check (auto_rate > 0),
  add constraint auto_price_complete check (not auto_price or (fiat_currency is not null and fiat_price is not null and auto_rate is not null));
create index on products(fiat_currency) where auto_price;
