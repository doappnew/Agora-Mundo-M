-- Photo du vendeur tenant sa pièce d'identité, en plus des trois premiers documents.
alter table identity_files drop constraint identity_files_kind_check;
alter table identity_files add constraint identity_files_kind_check check (kind in ('id_card','selfie','pi_menu','pi_kyc'));
