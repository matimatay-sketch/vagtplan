-- SMS: changed shifts (on publish) and new messages, next to push and e-mail,
-- plus login links sent by a leader. The text is built by the app from the
-- same payload as the push notification, so it never holds a message's text.
--
-- organization_settings.sms_enabled (off by default), sms_sender (shown as the
-- sender, max 11 characters) and sms_kinds (which events send SMS).
-- notification_setting.sms_schedule / sms_messages: the user's own choice.
-- The number is the employee's phone, read when the SMS is sent.

alter table public.organization_settings
  add column sms_enabled boolean not null default false,
  add column sms_sender text not null default 'Turnus' check (sms_sender ~ '^[A-Za-z0-9 ]{1,11}$'),
  add column sms_kinds text[] not null default '{schedule,message}'
    check (sms_kinds <@ array['schedule', 'message']::text[]);

alter table public.notification_setting
  add column sms_schedule boolean not null default true,
  add column sms_messages boolean not null default true;

create table public.sms_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  employee_id uuid not null,
  kind text not null check (kind in ('message', 'schedule', 'login')),
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  foreign key (organization_id, employee_id) references public.employee (organization_id, id)
);
create index sms_outbox_due_idx on public.sms_outbox (next_attempt_at) where status = 'pending';
create trigger sms_outbox_audit after insert or update or delete on public.sms_outbox
  for each row execute function private.audit_row();
-- Only the server (service role) reads and writes it.
alter table public.sms_outbox enable row level security;

create function private.queue_sms(org uuid, uid uuid, k text, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  emp uuid;
begin
  if uid is null or k not in ('schedule', 'message') then return; end if;
  if not exists (select 1 from public.organization_settings s
                 where s.organization_id = org and s.sms_enabled and k = any(s.sms_kinds)) then
    return;
  end if;
  if not coalesce((select case k when 'schedule' then n.sms_schedule else n.sms_messages end
                   from public.notification_setting n where n.organization_id = org and n.user_id = uid), true) then
    return;
  end if;
  select e.id into emp from public.employee e
  where e.organization_id = org and e.user_id = uid and e.archived_at is null
    and nullif(trim(coalesce(e.phone, '')), '') is not null;
  if emp is null then return; end if;
  insert into public.sms_outbox (organization_id, employee_id, kind, payload) values (org, emp, k, payload);
end $$;

-- Push and SMS are queued from the same events.
create or replace function private.queue_push(org uuid, uid uuid, k text, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if uid is not null and private.wants_push(org, uid, k) then
    insert into public.push_outbox (organization_id, user_id, kind, payload)
    values (org, uid, k, payload);
  end if;
  perform private.queue_sms(org, uid, k, payload);
end $$;

-- The user's SMS choices (Profil).
create function public.set_sms_preferences(p_org uuid, p_schedule boolean, p_messages boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.notification_setting (organization_id, user_id, sms_schedule, sms_messages)
  values (p_org, (select auth.uid()), p_schedule, p_messages)
  on conflict (organization_id, user_id) do update
    set sms_schedule = excluded.sms_schedule, sms_messages = excluded.sms_messages, updated_at = now();
end $$;
revoke execute on function public.set_sms_preferences(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_sms_preferences(uuid, boolean, boolean) to authenticated;

-- Server side: due SMS with the number and sender (only where SMS is on).
create function public.sms_claim(p_limit integer default 50)
returns table (id uuid, organization_id uuid, kind text, payload jsonb, attempts integer, phone text, sender text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select o.id from public.sms_outbox o
    where o.status = 'pending' and o.next_attempt_at <= now()
    order by o.next_attempt_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  )
  update public.sms_outbox o set attempts = o.attempts + 1, next_attempt_at = now() + interval '5 minutes'
  from due
  where o.id = due.id
  returning o.id, o.organization_id, o.kind, o.payload, o.attempts,
    (select e.phone from public.employee e where e.id = o.employee_id),
    (select s.sms_sender from public.organization_settings s where s.organization_id = o.organization_id);
end $$;

create function public.sms_result(p_id uuid, p_ok boolean, p_error text, p_give_up boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  select attempts into n from public.sms_outbox where id = p_id;
  update public.sms_outbox set
    status = case when p_ok then 'sent' when p_give_up then 'skipped' when n >= 4 then 'failed' else 'pending' end,
    sent_at = case when p_ok then now() end,
    last_error = case when p_ok then null else left(p_error, 500) end,
    next_attempt_at = case when p_ok or p_give_up or n >= 4 then next_attempt_at
                           else now() + (power(2, n - 1) * interval '1 minute') end
  where id = p_id;
end $$;
revoke execute on function public.sms_claim(integer) from public, anon, authenticated;
revoke execute on function public.sms_result(uuid, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.sms_claim(integer) to service_role;
grant execute on function public.sms_result(uuid, boolean, text, boolean) to service_role;

-- A login SMS sent by a leader: checked here, logged without the link.
create function public.log_login_sms(p_employee_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
  id uuid;
begin
  select e.organization_id into org from public.employee e where e.id = p_employee_id and e.archived_at is null;
  if org is null or not private.can_on_employee('employees.invite', p_employee_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organization_settings s where s.organization_id = org and s.sms_enabled) then
    raise exception 'sms is off' using errcode = 'P0001', hint = 'sms_off';
  end if;
  insert into public.sms_outbox (organization_id, employee_id, kind, status, created_by)
  values (org, p_employee_id, 'login', 'skipped', (select auth.uid()))
  returning sms_outbox.id into id;
  return id;
end $$;
revoke execute on function public.log_login_sms(uuid) from public, anon;
grant execute on function public.log_login_sms(uuid) to authenticated;
