-- Registering time like a time tracker: a description of the work and
-- switching project without stamping out.
--
-- time_entry.description: what the employee worked on (shown in lists,
-- reports and the calendar). Kept by corrections.
--
-- stamp(..., 'switch', ...): while stamped in, the employee switches to another
-- posting (fx projekt). The registration stays one registration (one shift,
-- one deviation check): the time so far becomes a span with the previous
-- values, and the new values cover the rest. Pay is split per span as for any
-- other posting. The client UUID is kept on the row, so a replay from the
-- offline queue returns the same registration.

alter table public.time_entry
  add column description text check (char_length(description) <= 500);

-- Each part is chosen on Opsætning (settings.manage) and is off until then.
-- time_description: off (not shown), optional or required (asked in the app).
alter table public.organization_settings
  add column time_switch_enabled boolean not null default false,
  add column time_description text not null default 'off'
    check (time_description in ('off', 'optional', 'required')),
  add column time_calendar_enabled boolean not null default false;

-- Corrections keep the description.
CREATE OR REPLACE FUNCTION public.correct_time_entry(p_id uuid, p_start_at timestamp with time zone, p_end_at timestamp with time zone, p_breaks jsonb, p_project_allocations jsonb, p_reason text, p_posting_allocations jsonb DEFAULT '[]'::jsonb, p_supplement_type_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  old public.time_entry;
  new_id uuid;
begin
  select * into old from public.time_entry where id = p_id for update;
  if old.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if not private.can_on_department('time.manage', old.department_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if old.status <> 'approved' or old.superseded_at is not null or old.archived_at is not null then
    raise exception 'only current approved registrations are corrected this way' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'a correction needs a reason' using errcode = '23514';
  end if;
  perform set_config('app.time_system', 'on', true);
  update public.time_entry set superseded_at = now() where id = old.id;
  perform set_config('app.time_system', 'off', true);
  insert into public.time_entry (organization_id, employee_id, department_id, shift_id, start_at, end_at,
    breaks, project_allocations, posting_allocations, supplement_type_ids, kind, source, status, note, description,
    deviation_reason, supersedes_id)
  values (old.organization_id, old.employee_id, old.department_id, old.shift_id, p_start_at, p_end_at,
    p_breaks, p_project_allocations, coalesce(p_posting_allocations, '[]'::jsonb),
    coalesce(p_supplement_type_ids, old.supplement_type_ids), old.kind, 'manual', 'pending', old.note, old.description,
    trim(p_reason), old.id)
  returning id into new_id;
  return new_id;
end $function$;

-- The posting rows after a switch at `at`: the open part (the row without
-- times) becomes a span from the last switch (or the start) to `at`, and the
-- new values cover the rest. Rows with times or minutes are kept.
create function private.switch_postings(entry public.time_entry, at timestamptz, new_values jsonb, client uuid)
returns jsonb language sql immutable set search_path = '' as $$
  with rows as (
    select r from jsonb_array_elements(entry.posting_allocations) r
  ),
  spans as (
    select r from rows
    where r ->> 'start_at' is not null and r ->> 'end_at' is not null
  ),
  minutes_rows as (
    select r from rows
    where not (r ->> 'start_at' is not null and r ->> 'end_at' is not null)
      and jsonb_typeof(r -> 'minutes') = 'number'
  ),
  rest as (
    select r from rows
    where not (r ->> 'start_at' is not null and r ->> 'end_at' is not null)
      and coalesce(jsonb_typeof(r -> 'minutes'), 'null') = 'null'
    limit 1
  ),
  segment as (
    select coalesce((select max((r ->> 'end_at')::timestamptz) from spans), entry.start_at) as from_at
  )
  select coalesce((select jsonb_agg(r) from spans), '[]'::jsonb)
    || coalesce((select jsonb_agg(r) from minutes_rows), '[]'::jsonb)
    -- The time since the last switch, with the values it had.
    -- (A switch within a minute replaces the values instead: no span of seconds.)
    || case when at >= (select from_at from segment) + interval '1 minute' then
         jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
           'values', coalesce((select r -> 'values' from rest), '{}'::jsonb),
           'start_at', (select from_at from segment),
           'end_at', at,
           'minutes', null,
           'client_id', (select r ->> 'client_id' from rest)
         )) || jsonb_build_object('minutes', null))
       else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object(
         'values', coalesce(new_values, '{}'::jsonb),
         'start_at', null, 'end_at', null, 'minutes', null,
         'client_id', client::text
       ));
$$;

CREATE OR REPLACE FUNCTION private.stamp_for(p_organization_id uuid, emp uuid, p_client_id uuid, p_action text, p_at timestamp with time zone, p_posting_allocations jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  at timestamptz := least(coalesce(p_at, now()), now());
  late boolean := abs(extract(epoch from now() - coalesce(p_at, now()))) > 300;
  existing uuid;
  open_entry public.time_entry;
  sh record;
  dept uuid;
begin
  -- Replays of an action already received return the same registration.
  select id into existing from public.time_entry
  where organization_id = p_organization_id and (client_id = p_client_id or end_client_id = p_client_id);
  if existing is not null then return existing; end if;
  -- A switch is recorded on the posting row it started.
  select id into existing from public.time_entry
  where employee_id = emp and start_at > now() - interval '8 days'
    and posting_allocations @> jsonb_build_array(jsonb_build_object('client_id', p_client_id::text));
  if existing is not null then return existing; end if;
  if at < now() - interval '7 days' then
    raise exception 'stamp too old' using errcode = '22023';
  end if;

  select * into open_entry from public.time_entry
  where employee_id = emp and status = 'open' and superseded_at is null and archived_at is null;

  if p_action = 'in' then
    if open_entry.id is not null then
      raise exception 'already stamped in' using errcode = 'P0001', hint = 'already_in';
    end if;
    -- The employee's published shift closest to the stamp (within 4 hours) that has no registration.
    select s.id, s.department_id, s.published into sh
    from public.shift s
    where s.published is not null and s.archived_at is null
      and (s.published ->> 'employee_id')::uuid = emp
      and abs(extract(epoch from (s.published ->> 'start_at')::timestamptz - at)) <= 4 * 3600
      and not exists (select 1 from public.time_entry t
                      where t.shift_id = s.id and t.superseded_at is null and t.archived_at is null)
    order by abs(extract(epoch from (s.published ->> 'start_at')::timestamptz - at))
    limit 1;
    if sh.id is not null then
      dept := sh.department_id;
    else
      select ed.department_id into dept from public.employee_department ed
      where ed.employee_id = emp order by ed.is_primary desc limit 1;
    end if;
    if dept is null then raise exception 'employee has no department' using errcode = '23514'; end if;
    insert into public.time_entry (organization_id, employee_id, department_id, shift_id, start_at,
      breaks, project_allocations, posting_allocations, kind, source, status, client_id, offline)
    values (p_organization_id, emp, dept, sh.id, at,
      coalesce(sh.published -> 'breaks', '[]'::jsonb), coalesce(sh.published -> 'project_allocations', '[]'::jsonb),
      coalesce(p_posting_allocations, sh.published -> 'posting_allocations', '[]'::jsonb),
      coalesce(sh.published ->> 'kind', 'work')::public.time_entry_kind, 'stamp', 'open', p_client_id, late)
    returning id into existing;
    return existing;
  elsif p_action = 'switch' then
    if not coalesce((select s.time_switch_enabled from public.organization_settings s
                     where s.organization_id = p_organization_id), false) then
      raise exception 'switching project is off' using errcode = 'P0001', hint = 'switch_off';
    end if;
    if open_entry.id is null then
      raise exception 'not stamped in' using errcode = 'P0001', hint = 'not_in';
    end if;
    if at < open_entry.start_at then at := open_entry.start_at; end if;
    update public.time_entry set
      posting_allocations = private.switch_postings(open_entry, at, p_posting_allocations -> 0 -> 'values', p_client_id),
      offline = offline or late
    where id = open_entry.id;
    return open_entry.id;
  elsif p_action = 'out' then
    if open_entry.id is null then
      raise exception 'not stamped in' using errcode = 'P0001', hint = 'not_in';
    end if;
    if at <= open_entry.start_at then at := open_entry.start_at + interval '1 minute'; end if;
    update public.time_entry set
      end_at = at, end_client_id = p_client_id, status = 'pending',
      breaks = private.fit_breaks(breaks, start_at, at),
      offline = offline or late,
      -- After a switch the rows are the employee's record of the day: kept.
      posting_allocations = case
        when exists (select 1 from jsonb_array_elements(posting_allocations) r where r ? 'client_id')
          then posting_allocations
        else coalesce(p_posting_allocations, posting_allocations) end
    where id = open_entry.id;
    return open_entry.id;
  end if;
  raise exception 'unknown action' using errcode = '22023';
end $function$;

-- Switching is not a stamp in or out: no location check and no workplace.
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

  if p_action = 'switch' then
    return private.stamp_for(p_organization_id, emp, p_client_id, p_action, p_at, p_posting_allocations);
  end if;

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
