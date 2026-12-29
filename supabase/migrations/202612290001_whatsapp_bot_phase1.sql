create table if not exists public.whatsapp_bot_bindings (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, phone_number text not null unique, status text not null default 'active' check (status in ('active','revoked')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.whatsapp_bot_events (event_id text primary key, phone_number text not null, received_at timestamptz not null default now());
alter table public.whatsapp_bot_bindings enable row level security;
alter table public.whatsapp_bot_events enable row level security;
revoke all on public.whatsapp_bot_bindings, public.whatsapp_bot_events from anon, authenticated;
grant select, insert, update on public.whatsapp_bot_bindings to service_role;
grant select, insert on public.whatsapp_bot_events to service_role;
