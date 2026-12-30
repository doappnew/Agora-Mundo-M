-- Textes saisis par les vendeurs, traduits une fois puis gardés (clé : empreinte du texte d'origine).
create table translations(hash text primary key, en text not null, created_at timestamptz not null default now());
alter table translations enable row level security;
insert into translations(hash,en) select md5(title),'Insulated tumbler' from products where id=1 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Straight insulated tumbler in high-quality stainless steel' from products where id=1 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Insulated bottle' from products where id=2 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Smart digital insulated bottle. Steel and sensor quality: food-grade stainless steel (type 304) with double vacuum wall: low-end LED caps sometimes let water in.
- Autonomy and battery
- Customisation (MOQ and rendering)' from products where id=2 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Smart TV' from products where id=3 on conflict do nothing;
insert into translations(hash,en) select md5(description),'4K UHD Android QLED LED smart TV. Screen with an LED panel and QLED filter, announced resolution of 4K UHD (3840 x 2160 pixels)' from products where id=3 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Tonewinner YX-01P' from products where id=4 on conflict do nothing;
insert into translations(hash,en) select md5(description),'A complete 5.1.4-channel home cinema set compatible with Dolby Atmos and DTS:X, designed to deliver huge 3D sound' from products where id=4 on conflict do nothing;
insert into translations(hash,en) select md5(title),'TSARADIA 5.1 home cinema with light-up tower speakers' from products where id=5 on conflict do nothing;
insert into translations(hash,en) select md5(description),'5.1 audio system: four floor-standing tower speakers, one centre speaker and a subwoofer.
Green light strips on the speakers and lit front panel on the subwoofer.
Front controls with dial and screen, AUX input.
Ideal for the living room: films, music and parties.' from products where id=5 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Tower fan with digital display' from products where id=6 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Slim white and black tower fan on a round base.
Round front screen: speed (low, medium, high), temperature in °C and timer.
Suits the living room, bedroom and office.' from products where id=6 on conflict do nothing;
insert into translations(hash,en) select md5(title),'5-blade pedestal fan, round base' from products where id=7 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Height-adjustable pedestal fan with five blades, protective grille and stable round base.
Buttons and dial on the column.
Three colours available: brown, blue or black.' from products where id=7 on conflict do nothing;
insert into translations(hash,en) select md5(title),'3-blade pedestal fan, cross base' from products where id=8 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Height-adjustable pedestal fan with three wide blades and a cross base.
Three speeds and stop button. ABS plastic back shell.
Colours available: blue or green.' from products where id=8 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Smartphone video kit: mount, microphone, LED light and tripod' from products where id=9 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Kit for filming with your phone: cage mount, microphone with windscreen, LED light and mini tripod grip.
Fits phones 55 to 88 mm wide.
For videos, live streams and interviews. Phone not included.' from products where id=9 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Men''s plain long-sleeved shirt' from products where id=29 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Classic long-sleeved shirt with pointed collar and matching buttons.
For the office and ceremonies.
Five colours: black, white, pink, burgundy or blue.
Send your size to the seller by message before ordering.' from products where id=29 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Men''s denim-look shirt with red buttons' from products where id=30 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Long-sleeved denim-look shirt with red buttons, chest pocket with brown trim and checked inner collar.
Colours: dark blue or light blue.
Send your size to the seller by message before ordering.' from products where id=30 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Cordless stick vacuum with lighted brush' from products where id=31 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Cordless stick vacuum with a motorised brush with lights and a transparent bin.
Light and easy to handle for floors at home.' from products where id=31 on conflict do nothing;
insert into translations(hash,en) select md5(title),'White quilted mattress' from products where id=32 on conflict do nothing;
insert into translations(hash,en) select md5(description),'White mattress with a quilted surface.
Before ordering, ask the seller which sizes and thicknesses are available.' from products where id=32 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Air purifier on wheels with screen' from products where id=33 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Air purifier on wheels, with a round screen showing temperature and humidity among other things, a light strip and mist diffusion on top.
For the living room, bedroom or office.' from products where id=33 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Stainless steel tank vacuum cleaner on wheels' from products where id=34 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Vacuum cleaner with a large stainless steel tank on wheels, with hose, rigid tube and floor brush.
For the home, workshop or business premises.' from products where id=34 on conflict do nothing;
insert into translations(hash,en) select md5(title),'Wireless gaming earbuds with charging case' from products where id=35 on conflict do nothing;
insert into translations(hash,en) select md5(description),'Gaming-style wireless earbuds, with a charging case showing battery level and coloured lighting.' from products where id=35 on conflict do nothing;
insert into translations(hash,en) values(md5('Poids'),'Weight') on conflict do nothing;
insert into translations(hash,en) values(md5('Couleur'),'Colour') on conflict do nothing;
insert into translations(hash,en) values(md5('Dimensions'),'Dimensions') on conflict do nothing;
insert into translations(hash,en) values(md5('Taille'),'Size') on conflict do nothing;
insert into translations(hash,en) values(md5('Noir, Rose, Blanc, Rouge '),'Black, Pink, White, Red') on conflict do nothing;
insert into translations(hash,en) values(md5('brut'),'gross') on conflict do nothing;
insert into translations(hash,en) values(md5('noir'),'black') on conflict do nothing;
insert into translations(hash,en) values(md5('LxHxP'),'WxHxD') on conflict do nothing;
insert into translations(hash,en) values(md5('7 cm (L)'),'7 cm (L)') on conflict do nothing;
insert into translations(hash,en) values(md5('32 pouce, 45 pouce, 55 pouce'),'32 inch, 45 inch, 55 inch') on conflict do nothing;
insert into translations(hash,en) values(md5('M -L-XL- XXL '),'M - L - XL - XXL') on conflict do nothing;
insert into translations(hash,en) values(md5('Livraison gratuite'),'Free delivery') on conflict do nothing;
insert into translations(hash,en) values(md5('3 à 7 jours'),'3 to 7 days') on conflict do nothing;
insert into translations(hash,en) values(md5('Bordeaux'),'Burgundy') on conflict do nothing;
insert into translations(hash,en) values(md5('Blanc'),'White') on conflict do nothing;
insert into translations(hash,en) values(md5('Bleu foncé'),'Dark blue') on conflict do nothing;
insert into translations(hash,en) values(md5('Camel'),'Camel') on conflict do nothing;
insert into translations(hash,en) values(md5('Marron'),'Brown') on conflict do nothing;
insert into translations(hash,en) values(md5('Rose'),'Pink') on conflict do nothing;
insert into translations(hash,en) values(md5('Noir'),'Black') on conflict do nothing;
insert into translations(hash,en) values(md5('Beige'),'Beige') on conflict do nothing;
insert into translations(hash,en) values(md5('Bleu clair'),'Light blue') on conflict do nothing;
insert into translations(hash,en) values(md5('Bleu'),'Blue') on conflict do nothing;
insert into translations(hash,en) values(md5('Vert'),'Green') on conflict do nothing;
insert into translations(hash,en) values(md5('Pour assurer la sécurité de chaque vente, chaque livraison sera masquée par un accusé de réception'),'To keep every sale secure, each delivery will be confirmed by an acknowledgement of receipt') on conflict do nothing;
insert into translations(hash,en) values(md5('Après la livraison chaque produit livré devra passer en statut livré'),'After delivery, each delivered product must be marked as delivered') on conflict do nothing;
insert into translations(hash,en) values(md5('Nous sommes spécialisés dans la vente des produits cosmétiques'),'We specialise in selling cosmetic products') on conflict do nothing;
