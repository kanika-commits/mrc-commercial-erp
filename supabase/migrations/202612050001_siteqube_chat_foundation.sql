begin;

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text,
  is_group boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_participants (
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id, user_id),
  unique (conversation_id, organization_id, user_id)
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sender_user_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists chat_conversations_org_updated_idx on public.chat_conversations(organization_id, updated_at desc);
create index if not exists chat_participants_user_org_idx on public.chat_participants(user_id, organization_id, conversation_id);
create index if not exists chat_messages_conversation_created_idx on public.chat_messages(conversation_id, created_at desc);

alter table public.chat_conversations enable row level security;
alter table public.chat_participants enable row level security;
alter table public.chat_messages enable row level security;

revoke all on public.chat_conversations, public.chat_participants, public.chat_messages from anon;
grant select, insert, update on public.chat_conversations, public.chat_participants, public.chat_messages to authenticated;

create or replace function public.chat_is_active_member(p_organization_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = p_user_id
      and m.membership_status = 'active'
  )
$$;

create or replace function public.chat_is_conversation_member(p_conversation_id uuid, p_organization_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.chat_participants p
    where p.conversation_id = p_conversation_id
      and p.organization_id = p_organization_id
      and p.user_id = p_user_id
  )
$$;

revoke all on function public.chat_is_active_member(uuid, uuid) from public;
revoke all on function public.chat_is_conversation_member(uuid, uuid, uuid) from public;
grant execute on function public.chat_is_active_member(uuid, uuid) to authenticated;
grant execute on function public.chat_is_conversation_member(uuid, uuid, uuid) to authenticated;

create policy chat_conversations_member_select on public.chat_conversations for select to authenticated
  using (public.chat_is_active_member(chat_conversations.organization_id, auth.uid()) and public.chat_is_conversation_member(chat_conversations.id, chat_conversations.organization_id, auth.uid()));
create policy chat_conversations_member_insert on public.chat_conversations for insert to authenticated
  with check (created_by = auth.uid() and public.chat_is_active_member(chat_conversations.organization_id, auth.uid()));
create policy chat_participants_member_select on public.chat_participants for select to authenticated
  using (public.chat_is_active_member(chat_participants.organization_id, auth.uid()) and public.chat_is_conversation_member(chat_participants.conversation_id, chat_participants.organization_id, auth.uid()));
create policy chat_participants_member_insert on public.chat_participants for insert to authenticated
  with check (public.chat_is_active_member(chat_participants.organization_id, auth.uid()) and public.chat_is_conversation_member(chat_participants.conversation_id, chat_participants.organization_id, auth.uid()) and public.chat_is_active_member(chat_participants.organization_id, chat_participants.user_id));
create policy chat_participants_member_update on public.chat_participants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy chat_messages_member_select on public.chat_messages for select to authenticated
  using (public.chat_is_active_member(chat_messages.organization_id, auth.uid()) and public.chat_is_conversation_member(chat_messages.conversation_id, chat_messages.organization_id, auth.uid()));
create policy chat_messages_member_insert on public.chat_messages for insert to authenticated
  with check (sender_user_id = auth.uid() and public.chat_is_active_member(chat_messages.organization_id, auth.uid()) and public.chat_is_conversation_member(chat_messages.conversation_id, chat_messages.organization_id, auth.uid()));

create or replace function public.chat_validate_organization_consistency()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'chat_participants' and not exists (select 1 from public.chat_conversations c where c.id = new.conversation_id and c.organization_id = new.organization_id) then
    raise exception 'Chat participant organization does not match conversation';
  end if;
  if tg_table_name = 'chat_messages' and not exists (select 1 from public.chat_conversations c where c.id = new.conversation_id and c.organization_id = new.organization_id) then
    raise exception 'Chat message organization does not match conversation';
  end if;
  return new;
end $$;

drop trigger if exists chat_participant_org_guard on public.chat_participants;
create trigger chat_participant_org_guard before insert or update on public.chat_participants for each row execute function public.chat_validate_organization_consistency();
drop trigger if exists chat_message_org_guard on public.chat_messages;
create trigger chat_message_org_guard before insert or update on public.chat_messages for each row execute function public.chat_validate_organization_consistency();

insert into public.erp_modules (module_group, module_code, module_name, route, status, sort_order)
values ('main', 'chat', 'Chat', '/chat', 'active', 5)
on conflict (module_code) do update set module_group = excluded.module_group, module_name = excluded.module_name, route = excluded.route, status = excluded.status;

commit;
