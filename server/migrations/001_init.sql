create extension if not exists pg_trgm;
create extension if not exists unaccent;

create table users(
  id bigint generated always as identity primary key,
  pi_uid text not null unique, username text not null,
  locale text not null default 'fr', blocked boolean not null default false,
  created_at timestamptz not null default now());
create table user_roles(
  user_id bigint not null references users, role text not null check (role in ('merchant','moderator','finance','super_admin')),
  primary key(user_id, role));

create table media(
  id uuid primary key default gen_random_uuid(), owner_id bigint not null references users,
  mime text not null, bytes bytea not null, created_at timestamptz not null default now());

create table categories(
  id bigint generated always as identity primary key,
  parent_id bigint references categories, slug text not null unique,
  name_fr text not null, name_en text not null, description text not null default '',
  icon text not null default '🛍️', image_url text, position int not null default 0, active boolean not null default true);

create table subscription_plans(
  id bigint generated always as identity primary key,
  code text not null unique, name text not null,
  price_monthly numeric(20,7) not null check (price_monthly > 0),
  price_yearly numeric(20,7) not null check (price_yearly > 0),
  max_products int check (max_products > 0), features jsonb not null default '[]',
  promotions boolean not null default false, rank int not null default 0, active boolean not null default true);

create table stores(
  id bigint generated always as identity primary key,
  owner_id bigint not null unique references users,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null, description text not null default '', about text not null default '',
  logo_url text, banner_url text, country text not null, city text not null, address text,
  contact text not null default '', shipping_policy text not null default '', return_policy text not null default '',
  shipping_fee numeric(20,7) not null default 0 check (shipping_fee >= 0),
  wallet_address text check (wallet_address ~ '^G[A-Z2-7]{55}$'),
  verification text not null default 'unverified' check (verification in ('unverified','verified')),
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now());
create table store_members(
  store_id bigint not null references stores, user_id bigint not null references users,
  permissions text[] not null default '{}', primary key(store_id,user_id));

create table subscriptions(
  id bigint generated always as identity primary key,
  user_id bigint not null references users, plan_id bigint not null references subscription_plans,
  period text not null check (period in ('month','year')),
  starts_at timestamptz not null, ends_at timestamptz not null,
  suspended boolean not null default false, created_at timestamptz not null default now());
create index on subscriptions(user_id, ends_at desc);

create table products(
  id bigint generated always as identity primary key,
  store_id bigint not null references stores, category_id bigint not null references categories,
  title text not null, description text not null default '', brand text not null default '',
  reference text not null default '', condition text not null default 'new' check (condition in ('new','used','refurbished')),
  price numeric(20,7) not null default 0 check (price >= 0),
  promo_price numeric(20,7) check (promo_price > 0),
  attributes jsonb not null default '{}', delivery_terms text not null default '', video_url text,
  status text not null default 'draft' check (status in ('draft','published','archived','blocked')),
  views int not null default 0, sales int not null default 0,
  rating numeric(3,2) not null default 0, rating_count int not null default 0,
  search text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (promo_price is null or promo_price < price));
create index on products(store_id);
create index on products(category_id, created_at desc) where status='published';
create index on products(sales desc) where status='published';
create index on products using gin(search gin_trgm_ops);
create table product_images(
  id bigint generated always as identity primary key,
  product_id bigint not null references products on delete cascade, url text not null, position int not null default 0);
create index on product_images(product_id, position);
create table product_variants(
  id bigint generated always as identity primary key,
  product_id bigint not null references products on delete cascade,
  label text not null default '', stock int not null default 0 check (stock >= 0), active boolean not null default true);
create index on product_variants(product_id);

create table cart_items(
  user_id bigint not null references users, variant_id bigint not null references product_variants on delete cascade,
  quantity int not null check (quantity between 1 and 99), primary key(user_id, variant_id));
create table favorites(
  user_id bigint not null references users, product_id bigint not null references products on delete cascade,
  primary key(user_id, product_id));

create table orders(
  id bigint generated always as identity primary key,
  buyer_id bigint not null references users, total numeric(20,7) not null check (total > 0),
  status text not null default 'pending_payment' check (status in ('pending_payment','paid','cancelled')),
  address jsonb not null, created_at timestamptz not null default now(), paid_at timestamptz);
create index on orders(buyer_id, created_at desc);
create table sub_orders(
  id bigint generated always as identity primary key,
  order_id bigint not null references orders, store_id bigint not null references stores,
  items_total numeric(20,7) not null, shipping_fee numeric(20,7) not null default 0,
  commission numeric(20,7) not null default 0,
  status text not null default 'pending_payment' check (status in
   ('pending_payment','paid','preparing','shipped','out_for_delivery','delivered','cancelled','disputed','refunded')),
  tracking text, delivered_at timestamptz, refund_txid text unique, unique(order_id, store_id));
create index on sub_orders(store_id, id desc);
create table order_items(
  id bigint generated always as identity primary key,
  sub_order_id bigint not null references sub_orders, product_id bigint not null references products,
  variant_id bigint references product_variants on delete set null,
  title text not null, variant_label text not null, unit_price numeric(20,7) not null, quantity int not null check (quantity > 0),
  commission_rate numeric(6,3) not null, commission numeric(20,7) not null);
create index on order_items(sub_order_id);

create table payments(
  id bigint generated always as identity primary key,
  user_id bigint not null references users, purpose text not null check (purpose in ('order','subscription')),
  order_id bigint references orders, plan_id bigint references subscription_plans, period text,
  amount numeric(20,7) not null check (amount > 0),
  pi_payment_id text unique, txid text unique, payer_address text,
  status text not null default 'created' check (status in ('created','approved','completed','cancelled','needs_review')),
  created_at timestamptz not null default now(), completed_at timestamptz);
create index on payments(user_id, created_at desc);
create unique index one_completed_per_order on payments(order_id) where status='completed';
create table payment_events(
  id bigint generated always as identity primary key, payment_id bigint not null references payments,
  event text not null, detail jsonb not null default '{}', at timestamptz not null default now());

create table commission_rules(
  id bigint generated always as identity primary key,
  category_id bigint unique references categories, store_id bigint unique references stores,
  rate numeric(6,3) not null check (rate >= 0 and rate <= 50),
  check (category_id is null or store_id is null));
create unique index one_default_rule on commission_rules((1)) where category_id is null and store_id is null;

create table payouts(
  id bigint generated always as identity primary key, store_id bigint not null references stores,
  amount numeric(20,7) not null check (amount > 0), txid text not null unique, wallet_address text not null,
  admin_id bigint not null references users, created_at timestamptz not null default now());

-- Registre : en ajout seul. Le solde est toujours la somme des écritures.
create table ledger_entries(
  id bigint generated always as identity primary key,
  account text not null check (account in ('platform','merchant_pending','merchant_available')),
  store_id bigint references stores,
  kind text not null check (kind in ('sale','commission','release','payout','subscription','adjustment')),
  amount numeric(20,7) not null,
  payment_id bigint references payments, sub_order_id bigint references sub_orders, payout_id bigint references payouts,
  note text not null default '', created_at timestamptz not null default now());
create index on ledger_entries(store_id, account);
create unique index ledger_once_sub on ledger_entries(sub_order_id, kind, account) where sub_order_id is not null;
create unique index ledger_once_subscription on ledger_entries(payment_id) where kind='subscription';

create table reviews(
  id bigint generated always as identity primary key,
  product_id bigint not null references products, user_id bigint not null references users,
  rating int not null check (rating between 1 and 5), comment text not null default '', reply text,
  created_at timestamptz not null default now(), unique(product_id,user_id));
create table notifications(
  id bigint generated always as identity primary key, user_id bigint not null references users,
  kind text not null, data jsonb not null default '{}', read boolean not null default false,
  created_at timestamptz not null default now());
create index on notifications(user_id, id desc);
create table messages(
  id bigint generated always as identity primary key, store_id bigint not null references stores,
  customer_id bigint not null references users, from_store boolean not null, body text not null,
  created_at timestamptz not null default now());
create index on messages(store_id, customer_id, id);
create table reports(
  id bigint generated always as identity primary key, user_id bigint not null references users,
  product_id bigint references products, sub_order_id bigint references sub_orders,
  kind text not null check (kind in ('report','dispute')), reason text not null,
  status text not null default 'open' check (status in ('open','resolved','rejected')),
  resolution text, created_at timestamptz not null default now());

create table audit_logs(
  id bigint generated always as identity primary key, actor_id bigint references users,
  action text not null, target text not null default '', detail jsonb not null default '{}',
  at timestamptz not null default now());
create table platform_settings(key text primary key, value jsonb not null);

create function forbid_change() returns trigger language plpgsql as
$$ begin raise exception 'append-only table %', tg_table_name; end $$;
create trigger ledger_immutable before update or delete on ledger_entries for each row execute function forbid_change();
create trigger audit_immutable before update or delete on audit_logs for each row execute function forbid_change();
create trigger events_immutable before update or delete on payment_events for each row execute function forbid_change();

insert into commission_rules(rate) values (5);
-- Tarifs de démarrage, à ajuster dans l'administration
insert into subscription_plans(code,name,price_monthly,price_yearly,max_products,features,promotions,rank) values
 ('starter','Starter',1,10,20,'["Boutique en ligne","20 produits","Gestion des commandes","Statistiques essentielles"]',false,1),
 ('business','Business',3,30,200,'["200 produits","Promotions","Statistiques avancées","Meilleure visibilité"]',true,2),
 ('premium','Premium',8,80,null,'["Produits illimités","Promotions","Mise en avant","Support prioritaire"]',true,3);
insert into categories(slug,name_fr,name_en,icon,position) values
 ('telephones','Téléphones','Phones','📱',1),('ordinateurs','Ordinateurs','Computers','💻',2),
 ('televisions','Télévisions','TVs','📺',3),('vetements','Vêtements','Clothing','👕',4),
 ('chaussures','Chaussures','Shoes','👟',5),('montres','Montres','Watches','⌚',6),
 ('accessoires','Accessoires','Accessories','👜',7),('electromenager','Électroménager','Appliances','🧺',8),
 ('meubles','Meubles','Furniture','🛋️',9),('alimentation','Alimentation','Food','🥑',10),
 ('auto','Auto et accessoires','Cars & accessories','🚗',11),('cosmetiques','Cosmétiques','Beauty','💄',12),
 ('construction','Matériaux de construction','Building materials','🧱',13),
 ('professionnel','Équipements professionnels','Professional equipment','🛠️',14),
 ('numerique','Produits numériques','Digital goods','💾',15);
