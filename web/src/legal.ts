export const LEGAL: Record<string, [string, string[]]> = {
  merchants: ['Conditions applicables aux marchands', ['L’inscription marchand se paie une seule fois en Pi et reste valable à vie. Aucun abonnement.', 'Une commission est prélevée sur chaque vente et apparaît dans votre registre.', 'Les fonds deviennent disponibles quand l’acheteur signe l’accusé de réception, puis sont reversés par l’administration.', 'Une boutique n’est visible qu’après validation par l’administrateur, qui examine le formulaire d’inscription. Un changement de nom ou de portefeuille demande une nouvelle validation.', 'La boutique peut être suspendue en cas de non-respect des règles.']],
  charter: ['Charte des vendeurs et des acheteurs', ['Vendeurs : avant l’ouverture de la boutique, envoyez votre nom complet, votre nom d’utilisateur Pi et les deux captures Pi demandées. Un faux document entraîne le blocage du compte.', 'Vendeurs : votre niveau (nouveau, confirmé, expert) est visible par les acheteurs. Il progresse avec les accusés de réception signés par des clients différents et les bonnes notes.', 'Vendeurs : décrivez vos produits avec exactitude, avec de vraies photos. La contrefaçon et les produits illégaux ou dangereux sont interdits.', 'Vendeurs : expédiez au plus tard 7 jours après le paiement. Passé ce délai, la commande passe en litige et l’acheteur doit être remboursé.', 'Vendeurs : pour déclarer un envoi, donnez un numéro de suivi ou une photo. Une fausse déclaration d’envoi est une fraude.', 'Vendeurs : ne demandez jamais un paiement en dehors de l’application et ne demandez jamais la phrase secrète Pi d’un client.', 'Acheteurs : donnez une adresse exacte, réceptionnez vos colis et signez l’accusé de réception dès que vous avez vérifié le colis. Les faux litiges sont interdits.', 'Tous : restez courtois dans les messages. Les insultes, menaces et discriminations sont interdites.', 'Litiges : chacun présente ses explications et ses photos dans le dossier. L’administration décide : paiement au vendeur ou remboursement.', 'Argent : le vendeur n’est payé qu’après la signature de l’accusé de réception par l’acheteur. Sans signature, l’argent reste bloqué, sans limite de temps. Après 7 jours de livraison ou 21 jours d’expédition, l’administration peut ouvrir un dossier et décider.', 'Sanctions : avertissement, retrait de la validation, suspension de la boutique ou blocage du compte. À partir de 3 litiges, la boutique est examinée.']],
  help: ['Centre d’assistance', ['Commander : ouvrez un produit dans la galerie du vendeur, touchez « Passer la commande », choisissez votre pays de livraison puis payez en Pi.', 'Parler au vendeur : touchez « Discuter en ligne » sur le produit. Vos conversations sont dans « Messages ».', 'Recevoir : quand le colis arrive, ouvrez « Gérer les commandes », vérifiez le colis, puis signez l’accusé de réception.', 'Un problème : avant de confirmer la réception, touchez « Signaler un problème » sur la commande. L’administration examine le litige.', 'Vendre : ouvrez « Comment vendre sur Agora Mundo », créez votre boutique et indiquez vos zones de livraison.', 'Ne communiquez jamais votre phrase secrète Pi, à personne.']],
  refunds: ['Livraison et remboursement', ['Chaque marchand fixe ses frais et sa politique de livraison et de retour.', 'En cas de litige, l’administration examine le dossier. Un remboursement est exécuté sur la blockchain Pi et tracé.', 'L’argent reste bloqué tant que l’acheteur n’a pas signé l’accusé de réception. Signalez tout problème avant de signer.']],
};

/** Documents acceptés avant la connexion. */
export const TERMS: [string, string[]][] = [
  ['Objet et acceptation', [
    'Les présentes conditions règlent l’usage d’Agora Mundo, un centre commercial en ligne accessible dans Pi Browser.',
    'Vous devez les lire et les accepter avant de vous connecter. Si vous ne les acceptez pas, n’utilisez pas l’application.',
  ]],
  ['Rôle d’Agora Mundo', [
    'Agora Mundo met en relation des acheteurs et des boutiques indépendantes. Les produits sont vendus par les boutiques, pas par Agora Mundo.',
    'Chaque vendeur est responsable de ses produits, de ses descriptions, de ses prix, de ses livraisons et du respect des lois qui s’appliquent à lui.',
  ]],
  ['Compte et accès', [
    'La connexion se fait uniquement avec votre compte Pi. Agora Mundo ne vous demandera jamais votre phrase secrète Pi.',
    'Vous devez avoir au moins 18 ans pour acheter ou vendre.',
    'Vous êtes responsable de ce qui est fait avec votre compte.',
  ]],
  ['Prix et paiements', [
    'Les prix sont affichés en Pi et fixés par les boutiques. Les frais de livraison dépendent de la zone choisie et sont affichés avant le paiement.',
    'Le paiement se fait dans l’application avec votre portefeuille Pi. Une transaction sur la blockchain Pi ne peut pas être annulée : un remboursement est une nouvelle transaction.',
    'Ne payez jamais un vendeur en dehors de l’application : ce paiement ne serait pas protégé.',
  ]],
  ['Conditions pour les acheteurs', [
    'Donnez un nom, un téléphone et une adresse de livraison exacts.',
    'Réceptionnez vos colis et signez l’accusé de réception dès que vous avez vérifié le colis.',
    'Signalez tout problème avant de confirmer la réception. Les faux litiges sont interdits.',
  ]],
  ['Conditions pour les vendeurs', [
    'L’inscription marchand se paie une seule fois en Pi, au montant affiché avant le paiement. Elle reste valable à vie.',
    'Une boutique n’est visible qu’après validation. Un changement de nom ou de portefeuille demande une nouvelle validation.',
    'Décrivez vos produits avec exactitude, avec de vraies photos.',
    'Expédiez au plus tard 7 jours après le paiement. Passé ce délai, la commande passe en litige et l’acheteur doit être remboursé.',
    'Pour déclarer un envoi, donnez un numéro de suivi ou une photo. Une fausse déclaration d’envoi est une fraude.',
    'Ne demandez jamais un paiement en dehors de l’application, ni la phrase secrète Pi d’un client.',
    'Utilisez les coordonnées des acheteurs uniquement pour livrer leur commande.',
  ]],
  ['Commission et versement au vendeur', [
    'Une commission est prélevée sur chaque vente et apparaît dans le registre du vendeur.',
    'Le vendeur n’est payé qu’après la signature de l’accusé de réception. Les fonds disponibles lui sont ensuite reversés sur le portefeuille déclaré.',
    'Sans signature de l’accusé de réception, l’argent reste bloqué, sans limite de temps. Après 7 jours de livraison ou 21 jours d’expédition, l’administration peut ouvrir un dossier et décider.',
  ]],
  ['Produits et comportements interdits', [
    'Sont interdits : les produits illégaux, dangereux, volés ou contrefaits, les armes, les drogues et tout contenu pornographique, violent ou haineux.',
    'Sont aussi interdits : la fraude, les faux avis, l’usurpation d’identité, le harcèlement et toute tentative de perturber le service.',
    'Dans les messages, restez courtois. Les insultes, menaces et discriminations sont interdites.',
  ]],
  ['Vos contenus', [
    'Vous gardez vos droits sur les textes et les photos que vous publiez, et vous garantissez avoir le droit de les utiliser.',
    'Vous autorisez Agora Mundo à les afficher et à les traduire pour faire fonctionner le service.',
  ]],
  ['Litiges, remboursements et sanctions', [
    'En cas de litige, chacun présente ses explications et ses photos dans le dossier. L’administration décide du paiement au vendeur ou du remboursement.',
    'Selon la gravité : avertissement, retrait de la validation, suspension de la boutique ou blocage du compte. À partir de 3 litiges, la boutique est examinée.',
  ]],
  ['Disponibilité et responsabilité', [
    'Nous faisons de notre mieux pour que le service fonctionne, sans garantir qu’il soit disponible à tout moment.',
    'Dans les limites permises par la loi, Agora Mundo n’est pas responsable des défauts des produits vendus par les boutiques.',
    'Pi Network est un service indépendant, avec ses propres conditions.',
  ]],
  ['Changements et contact', [
    'Ces conditions peuvent évoluer. Les changements importants vous seront présentés pour une nouvelle acceptation.',
    'Pour une question, une plainte ou un avis, touchez « Aide » sur l’accueil.',
  ]],
];
export const PRIVACY: [string, string[]][] = [
  ['Qui traite vos données', [
    'Agora Mundo traite les données nécessaires au fonctionnement de son centre commercial en ligne. Vous pouvez nous joindre par le bouton « Aide ».',
  ]],
  ['Données que nous recevons et conservons', [
    'De Pi Network : votre identifiant pour cette application et votre pseudo. Nous ne demandons ni e-mail, ni mot de passe, ni phrase secrète.',
    'Pour vos commandes : votre nom, votre téléphone, votre adresse de livraison, les articles, les montants et les références de paiement.',
    'Pour les vendeurs : le nom et la description de la boutique, la ville, le pays, les contacts, les photos, les zones de livraison et l’adresse publique du portefeuille.',
    'Pour vérifier les vendeurs et prévenir la fraude : le nom complet, le nom d’utilisateur Pi et deux captures de l’application Pi Network (pseudo et état du KYC). Nous ne demandons pas de pièce d’identité. Seule l’administration peut les consulter, et chaque consultation est enregistrée.',
    'Vos messages aux vendeurs et à l’assistance, les photos envoyées, vos avis, signalements et dossiers de litige.',
    'Votre dernière activité, pour afficher « En ligne », et la lecture de vos messages, pour afficher « Lu ».',
    'Des journaux techniques (par exemple l’adresse IP) pour la sécurité.',
  ]],
  ['Pourquoi nous les utilisons', [
    'Vous connecter, traiter les commandes et les paiements, livrer, permettre les discussions, régler les litiges, prévenir la fraude et respecter nos obligations.',
  ]],
  ['Qui peut les voir', [
    'Le vendeur concerné reçoit les données de livraison de votre commande. Les informations d’une boutique sont publiques.',
    'L’administration peut consulter les données utiles à l’assistance, à un litige ou à la lutte contre la fraude.',
    'Les transactions Pi sont enregistrées sur une blockchain publique.',
    'Nous ne vendons pas vos données.',
  ]],
  ['Prestataires', [
    'L’hébergement (Render) et la base de données (Supabase) traitent les données pour notre compte, avec des serveurs en Europe.',
    'Pour l’affichage en anglais, les textes publiés par les vendeurs peuvent être envoyés au service de traduction MyMemory. Vos messages ne le sont pas.',
  ]],
  ['Sur votre appareil', [
    'L’application garde sur votre appareil la langue choisie, votre accord, votre session et vos produits favoris. Elle n’utilise pas de publicité ni de suivi publicitaire.',
  ]],
  ['Conservation et sécurité', [
    'Les données sont conservées tant que le compte sert, puis le temps nécessaire aux litiges et aux obligations légales. Les écritures comptables sont conservées.',
    'Le dossier de vérification d’un vendeur est conservé tant que sa boutique existe, puis le temps nécessaire aux litiges et aux obligations légales.',
    'La connexion est chiffrée et les accès sont limités. Aucun système n’est cependant sûr à 100 %.',
  ]],
  ['Vos droits', [
    'Vous pouvez demander à consulter, corriger ou supprimer vos données, ou vous opposer à un usage, en écrivant à l’assistance.',
  ]],
  ['Changements', [
    'Cette politique peut évoluer. Les changements importants vous seront présentés pour une nouvelle acceptation.',
  ]],
];
