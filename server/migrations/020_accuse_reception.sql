-- Accusé de réception signé par l'acheteur : sans lui, l'argent reste bloqué.
alter table sub_orders
  add column receipt_signed_at timestamptz,
  add column receipt_reminded_at timestamptz,
  add column receipt_escalated_at timestamptz;
