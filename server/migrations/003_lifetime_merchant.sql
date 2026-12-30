-- Inscription marchand unique, payée une fois, valable à vie. La commission sur les ventes reste.
alter table subscriptions drop constraint subscriptions_period_check;
alter table subscriptions add constraint subscriptions_period_check check (period in ('month','year','life'));
update subscription_plans set active=false;
insert into subscription_plans(code,name,price_monthly,price_yearly,max_products,features,promotions,rank)
values('lifetime','Marchand à vie',10,10,null,
 '["Boutique à vie, sans abonnement","Produits illimités","Promotions","Statistiques de vente","Messagerie avec les clients"]',true,10);
alter table users add column privacy_version int, add column privacy_accepted_at timestamptz;
