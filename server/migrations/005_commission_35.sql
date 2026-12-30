-- Commission par défaut : 35 % du prix des articles, identique sur Testnet et Mainnet (décision de l'exploitant).
-- Les commandes déjà passées gardent le taux enregistré à l'achat ; l'administrateur peut le modifier.
update commission_rules set rate = 35 where category_id is null and store_id is null;
