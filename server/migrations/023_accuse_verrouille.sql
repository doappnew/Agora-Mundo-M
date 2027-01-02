-- La base elle-même refuse de créditer un vendeur sans accusé signé, ou décision de litige prise par l'administration.
alter table sub_orders add column released_by bigint references users;
create function guard_release() returns trigger language plpgsql as $$ begin
  if new.account='merchant_available' and new.kind not in ('release','payout') then raise exception 'credit vendeur interdit : %', new.kind; end if;
  if new.kind='release' and not exists(select 1 from sub_orders where id=new.sub_order_id and store_id=new.store_id and (receipt_signed_at is not null or released_by is not null))
    then raise exception 'accuse de reception non signe'; end if;
  return new; end $$;
create trigger ledger_needs_receipt before insert on ledger_entries for each row execute function guard_release();
create function guard_receipt() returns trigger language plpgsql as $$ begin
  if new.receipt_signed_at is distinct from old.receipt_signed_at and (old.receipt_signed_at is not null or old.status not in ('shipped','out_for_delivery'))
    then raise exception 'accuse de reception non modifiable'; end if;
  if new.released_by is distinct from old.released_by and (old.released_by is not null or old.status <> 'disputed')
    then raise exception 'decision impossible hors litige'; end if;
  return new; end $$;
create trigger receipt_locked before update on sub_orders for each row execute function guard_receipt();

-- Le dossier du vendeur se limite au nom, au pseudo Pi et aux deux captures : plus de pièce d'identité.
alter table identity_files drop constraint identity_files_kind_check;
delete from identity_files where kind in ('id_card','selfie');
alter table identity_files add constraint identity_files_kind_check check (kind in ('pi_menu','pi_kyc'));
alter table seller_identity add column pi_username text not null default '';
