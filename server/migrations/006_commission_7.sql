-- Commission par défaut : 7 % du prix des articles (décision de l'exploitant ; la retenue App Studio ne s'applique pas).
update commission_rules set rate = 7 where category_id is null and store_id is null;
