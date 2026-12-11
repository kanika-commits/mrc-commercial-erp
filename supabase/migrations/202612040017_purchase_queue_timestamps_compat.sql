-- Purchase Queue compatibility: preserve approval timestamps used by the
-- approved-line queue and its take-up workflow.
alter table if exists public.purchase_requisitions
  add column if not exists purchase_pending_at timestamptz,
  add column if not exists purchase_taken_up_at timestamptz;

comment on column public.purchase_requisitions.purchase_pending_at is
  'When the approved requisition entered the Purchase Queue.';
comment on column public.purchase_requisitions.purchase_taken_up_at is
  'When a purchaser took up the approved requisition.';
