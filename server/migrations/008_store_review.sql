-- Une boutique n'est publique qu'après validation par un administrateur ; le motif d'un refus est conservé ici.
alter table stores add column review_note text;
