-- "Min dag" on the phone, the notification bell and km from addresses.
--
-- organization_settings.quick_actions_enabled: shortcuts on Oversigt and the
--   "+" button in the phone's bottom bar (on by default).
-- organization_settings.notification_bell_enabled: the bell with the user's
--   notifications (on by default).
-- organization_settings.mileage_routing_enabled: "Beregn km" on Kørsel sends
--   the trip's addresses to the routing provider (off by default; the server
--   also needs ROUTING_PROVIDER and a key).
-- notification: the user's in-app notifications (the bell). Written by
--   private.queue_push for the same events as push, whether or not the user
--   has a phone with push; never holds message text. Read with read_at, never
--   deleted. Messages are not copied here: they have their own unread count.

alter table public.organization_settings
  add column quick_actions_enabled boolean not null default true,
  add column notification_bell_enabled boolean not null default true,
  add column mileage_routing_enabled boolean not null default false;

create table public.notification (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('schedule', 'absence_decided', 'absence_requested')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notification_user_idx on public.notification (organization_id, user_id, created_at desc);
create trigger notification_audit after insert or update or delete on public.notification
  for each row execute function private.audit_row();
create trigger notification_org_immutable before update on public.notification
  for each row execute function private.forbid_org_change();
alter table public.notification enable row level security;
create policy notification_select on public.notification for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(organization_id));
-- Written by private.queue_push; marked read with mark_notifications_read.

create or replace function private.queue_push(org uuid, uid uuid, k text, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if uid is not null and k in ('schedule', 'absence_decided', 'absence_requested') then
    insert into public.notification (organization_id, user_id, kind, payload)
    values (org, uid, k, payload);
  end if;
  if uid is not null and private.wants_push(org, uid, k) then
    insert into public.push_outbox (organization_id, user_id, kind, payload)
    values (org, uid, k, payload);
  end if;
  perform private.queue_sms(org, uid, k, payload);
end $$;

-- The bell was opened: everything the caller has seen is read.
create function public.mark_notifications_read(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.notification set read_at = now()
  where organization_id = p_org and user_id = (select auth.uid()) and read_at is null;
end $$;
revoke execute on function public.mark_notifications_read(uuid) from public, anon;
grant execute on function public.mark_notifications_read(uuid) to authenticated;
