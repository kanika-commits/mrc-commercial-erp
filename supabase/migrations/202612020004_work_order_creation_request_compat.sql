-- Prepared clone-safe compatibility migration; do not apply automatically.
-- The source Work Order routes use creation_request_id for idempotency and
-- pilot ownership, but the original work_orders foundation did not define it.
-- This adds only the missing nullable column and index; it creates no rows and
-- does not assign or modify any organization.
alter table public.work_orders
  add column if not exists creation_request_id uuid;

create unique index if not exists work_orders_organization_creation_request_uidx
  on public.work_orders (organization_id, creation_request_id)
  where creation_request_id is not null;
