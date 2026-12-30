export const LEGAL: Record<string, [string, string[]]> = {
  privacy: ['Politique de confidentialité', [
    'Agora Mundo est une place de marché : des acheteurs y achètent à des marchands indépendants, en Pi.',
    'À la connexion, nous recevons de Pi Network votre identifiant pour cette application et votre pseudo. Nous ne demandons ni e-mail, ni mot de passe, ni phrase secrète.',
    'Quand vous commandez, votre nom, votre téléphone et votre adresse de livraison sont transmis aux seuls marchands concernés.',
    'Nous conservons vos commandes, paiements, avis, messages et signalements pour faire fonctionner le service, régler les litiges et lutter contre la fraude.',
    'Les marchands publient le nom de leur boutique, leur ville, leur pays, leurs contacts et leurs photos. Ces informations sont visibles par les utilisateurs.',
    'Nos prestataires d’hébergement et de base de données traitent ces données pour notre compte. Nous ne les vendons pas.',
    'Vous pouvez demander la consultation, la correction ou la suppression de vos données. Les écritures comptables sont conservées.',
  ]],
  terms: ['Conditions d’utilisation', ['Agora Mundo met en relation des acheteurs et des marchands indépendants. Chaque marchand est responsable de ses produits.', 'Les prix sont exprimés en Pi. Les produits illégaux, dangereux ou contrefaits sont interdits et peuvent être retirés.', 'Un litige peut être ouvert avant la confirmation de réception.']],
  merchants: ['Conditions applicables aux marchands', ['L’inscription marchand se paie une seule fois en Pi et reste valable à vie. Aucun abonnement.', 'Une commission est prélevée sur chaque vente et apparaît dans votre registre.', 'Les fonds deviennent disponibles quand l’acheteur confirme la réception, puis sont reversés par l’administration.', 'Une boutique n’est visible qu’après validation par l’administrateur, qui examine le formulaire d’inscription. Un changement de nom ou de portefeuille demande une nouvelle validation.', 'La boutique peut être suspendue en cas de non-respect des règles.']],
  charter: ['Charte des vendeurs et des acheteurs', ['Vendeurs : décrivez vos produits avec exactitude, avec de vraies photos. La contrefaçon et les produits illégaux ou dangereux sont interdits.', 'Vendeurs : expédiez au plus tard 7 jours après le paiement. Passé ce délai, la commande passe en litige et l’acheteur doit être remboursé.', 'Vendeurs : pour déclarer un envoi, donnez un numéro de suivi ou une photo. Une fausse déclaration d’envoi est une fraude.', 'Vendeurs : ne demandez jamais un paiement en dehors de l’application et ne demandez jamais la phrase secrète Pi d’un client.', 'Acheteurs : donnez une adresse exacte, réceptionnez vos colis et confirmez la réception dès qu’elle a lieu. Les faux litiges sont interdits.', 'Tous : restez courtois dans les messages. Les insultes, menaces et discriminations sont interdites.', 'Litiges : chacun présente ses explications et ses photos dans le dossier. L’administration décide : paiement au vendeur ou remboursement.', 'Argent : le vendeur n’est payé qu’après la réception confirmée. Sans confirmation ni litige, elle l’est automatiquement 7 jours après la mise en livraison, ou 21 jours après l’expédition.', 'Sanctions : avertissement, retrait de la validation, suspension de la boutique ou blocage du compte. À partir de 3 litiges, la boutique est examinée.']],
  help: ['Centre d’assistance', ['Commander : ouvrez un produit dans la galerie du vendeur, touchez « Passer la commande », choisissez votre pays de livraison puis payez en Pi.', 'Parler au vendeur : touchez « Discuter en ligne » sur le produit. Vos conversations sont dans « Messages ».', 'Recevoir : quand le colis arrive, ouvrez « Gérer les commandes » et touchez « J’ai reçu le colis ».', 'Un problème : avant de confirmer la réception, touchez « Signaler un problème » sur la commande. L’administration examine le litige.', 'Vendre : ouvrez « Comment vendre sur Agora Mundo », créez votre boutique et indiquez vos zones de livraison.', 'Ne communiquez jamais votre phrase secrète Pi, à personne.']],
  refunds: ['Livraison et remboursement', ['Chaque marchand fixe ses frais et sa politique de livraison et de retour.', 'En cas de litige, l’administration examine le dossier. Un remboursement est exécuté sur la blockchain Pi et tracé.', 'Sans confirmation ni litige, la réception est confirmée automatiquement 7 jours après la mise en livraison (21 jours après l’expédition). Signalez tout problème avant ce délai.']],
};

/** Les conditions d'utilisation rassemblent tout : les mêmes phrases que la charte, classées par public. */
const about = (who: string) => LEGAL.charter![1].filter(p => p.startsWith(`${who} :`));
export const TERMS: [string, string[]][] = [
  ['Règles générales', [...LEGAL.terms![1], ...about('Tous'), 'En utilisant Agora Mundo, vous acceptez ces conditions.']],
  ['Conditions pour les clients', [...about('Acheteurs'), 'Ne payez jamais en dehors de l’application et ne communiquez jamais votre phrase secrète Pi.']],
  ['Conditions pour les vendeurs', [...about('Vendeurs'), ...LEGAL.merchants![1]]],
  ['Paiements', [...about('Argent')]],
  ['Livraison et remboursement', LEGAL.refunds![1]],
  ['Litiges et sanctions', [...about('Litiges'), ...about('Sanctions')]],
  ['Données et assistance', ['La politique de confidentialité explique quelles données sont conservées.', 'Pour une plainte, un avis ou une préoccupation, touchez « Aide » sur l’accueil.']],
];
