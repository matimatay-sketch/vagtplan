-- Automatic stamp-out (Regelhåndtering): an open registration is closed when
-- it has been open longer than organization_settings.auto_stamp_out_hours.
-- The end is the planned end of its shift when there is one (and it lies
-- within the limit), else the start plus the limit. Such registrations are
-- marked (auto_closed) so the approver sees them. Run by the daily cron, and
-- before a new stamp-in, so a forgotten stamp-out never blocks the next one.

alter table public.organization_settings
  add column auto_stamp_out_hours integer check (auto_stamp_out_hours between 4 and 48);

alter table public.time_entry add column auto_closed boolean not null default false;

create function private.auto_close(t public.time_entry, limit_hours integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  plan_end timestamptz;
  e timestamptz;
begin
  select (s.published ->> 'end_at')::timestamptz into plan_end from public.shift s where s.id = t.shift_id;
  e := t.start_at + make_interval(hours => limit_hours);
  if plan_end is not null and plan_end > t.start_at and plan_end < e then e := plan_end; end if;
  update public.time_entry set end_at = e, status = 'pending', auto_closed = true,
    breaks = private.fit_breaks(breaks, start_at, e)
  where id = t.id and status = 'open';
end $$;

-- Closes the organization's (or all organizations') overdue open registrations.
create function private.auto_stamp_out(p_organization_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  t public.time_entry;
  n integer := 0;
begin
  for r in
    select x.id, s.auto_stamp_out_hours as h
    from public.time_entry x
    join public.organization_settings s on s.organization_id = x.organization_id
    where x.status = 'open' and x.superseded_at is null and x.archived_at is null
      and s.auto_stamp_out_hours is not null
      and (p_organization_id is null or x.organization_id = p_organization_id)
      and x.start_at < now() - make_interval(hours => s.auto_stamp_out_hours)
  loop
    select * into t from public.time_entry where id = r.id;
    perform private.auto_close(t, r.h);
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.run_auto_stamp_out() returns integer
language sql security definer set search_path = '' as $$
  select private.auto_stamp_out(null);
$$;
revoke execute on function public.run_auto_stamp_out() from public, anon, authenticated;
grant execute on function public.run_auto_stamp_out() to service_role;

-- Before stamping, the employee's own overdue registration is closed.
create or replace function public.stamp(p_organization_id uuid, p_client_id uuid, p_action text,
  p_at timestamptz, p_posting_allocations jsonb default null,
  p_latitude double precision default null, p_longitude double precision default null,
  p_accuracy double precision default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  emp uuid;
  existing uuid;
  loc record;
  entry uuid;
  t public.time_entry;
  h integer;
begin
  select e.id into emp from public.employee e
  where e.organization_id = p_organization_id and e.user_id = (select auth.uid()) and e.archived_at is null;
  if emp is null or not private.is_member(p_organization_id) then
    raise exception 'not an employee' using errcode = '42501';
  end if;
  -- A replay of a stamp already received returns it without checking again.
  select id into existing from public.time_entry
  where organization_id = p_organization_id and (client_id = p_client_id or end_client_id = p_client_id);
  if existing is not null then return existing; end if;

  select s.auto_stamp_out_hours into h from public.organization_settings s
  where s.organization_id = p_organization_id;
  if h is not null and p_action = 'in' then
    for t in
      select * from public.time_entry x
      where x.employee_id = emp and x.status = 'open' and x.superseded_at is null and x.archived_at is null
        and x.start_at < coalesce(p_at, now()) - make_interval(hours => h)
    loop
      perform private.auto_close(t, h);
    end loop;
  end if;

  select * into loc from private.stamp_location(p_organization_id, emp, p_latitude, p_longitude, p_accuracy);
  entry := private.stamp_for(p_organization_id, emp, p_client_id, p_action, p_at, p_posting_allocations);
  if loc.workplace_id is not null then
    perform set_config('app.stamp_location', 'on', true);
    if p_action = 'in' then
      update public.time_entry set start_workplace_id = loc.workplace_id, start_distance_m = loc.distance_m
      where id = entry;
    else
      update public.time_entry set end_workplace_id = loc.workplace_id, end_distance_m = loc.distance_m
      where id = entry;
    end if;
    perform set_config('app.stamp_location', 'off', true);
  end if;
  return entry;
end $$;
