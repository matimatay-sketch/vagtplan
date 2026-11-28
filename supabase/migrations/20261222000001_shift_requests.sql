-- Shift requests from the employee about their own published shift:
--   release: give the shift up, so it becomes open for colleagues;
--   change:  other times (e.g. leave early), with a reason.
-- The department's leader approves in Aktiviteter, unless the department lets
-- releases through directly (department.release_requires_approval = false).
-- organization_settings.release_min_days: no requests closer to the start.

alter table public.department add column release_requires_approval boolean not null default true;
alter table public.organization_settings
  add column release_min_days integer not null default 0 check (release_min_days between 0 and 60);

create type public.shift_request_kind as enum ('release', 'change');

create table public.shift_request (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  department_id uuid not null,
  shift_id uuid not null references public.shift (id),
  employee_id uuid not null,
  kind public.shift_request_kind not null,
  new_start_at timestamptz,
  new_end_at timestamptz,
  note text check (note is null or length(note) <= 500),
  status public.open_shift_request_status not null default 'requested',
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employee (organization_id, id),
  foreign key (organization_id, department_id) references public.department (organization_id, id),
  check ((kind = 'change') = (new_start_at is not null and new_end_at is not null)),
  check (new_end_at is null or new_end_at > new_start_at)
);
create unique index shift_request_open_idx on public.shift_request (shift_id) where status = 'requested';
create index shift_request_dept_idx on public.shift_request (department_id, status);
create trigger shift_request_audit after insert or update or delete on public.shift_request
  for each row execute function private.audit_row();
alter table public.shift_request enable row level security;
create policy shift_request_select on public.shift_request for select to authenticated
  using (private.is_self(employee_id) or private.can_on_department('schedule.manage', department_id));

-- Moves the published shift to the new times (or makes it open).
create function private.apply_shift_request(r public.shift_request) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.publishing', 'on', true);
  perform set_config('app.swapping', 'on', true);
  if r.kind = 'release' then
    update public.shift set employee_id = null,
      published = published || jsonb_build_object('employee_id', null), published_at = now()
    where id = r.shift_id;
  else
    update public.shift set start_at = r.new_start_at, end_at = r.new_end_at,
      breaks = private.fit_breaks(breaks, r.new_start_at, r.new_end_at),
      published = published || jsonb_build_object('start_at', r.new_start_at, 'end_at', r.new_end_at,
        'breaks', private.fit_breaks(published -> 'breaks', r.new_start_at, r.new_end_at)),
      published_at = now()
    where id = r.shift_id;
  end if;
  perform set_config('app.swapping', 'off', true);
  perform set_config('app.publishing', 'off', true);
end $$;

-- The employee asks. Returns 'approved' (applied at once) or 'requested'.
create function public.request_shift_change(p_shift_id uuid, p_kind public.shift_request_kind,
  p_new_start_at timestamptz default null, p_new_end_at timestamptz default null, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  s public.shift;
  me uuid;
  min_days integer;
  approval boolean;
  r public.shift_request;
begin
  select * into s from public.shift where id = p_shift_id for update;
  if s.id is null then raise exception 'shift not found' using errcode = 'P0002'; end if;
  me := private.my_employee_id(s.organization_id);
  if me is null or not private.swappable(s, me) then
    raise exception 'not your upcoming shift' using errcode = 'P0001', hint = 'not_your_shift';
  end if;
  select release_min_days into min_days from public.organization_settings where organization_id = s.organization_id;
  if s.start_at < now() + make_interval(days => coalesce(min_days, 0)) and p_kind = 'release' then
    raise exception 'too close to the start' using errcode = 'P0001', hint = 'too_late';
  end if;
  if p_kind = 'change' and (p_new_start_at is null or p_new_end_at is null or p_new_end_at <= p_new_start_at
                            or nullif(trim(coalesce(p_note, '')), '') is null) then
    raise exception 'times and a reason are needed' using errcode = '23514', hint = 'change_invalid';
  end if;
  if exists (select 1 from public.shift_request x where x.shift_id = s.id and x.status = 'requested') then
    raise exception 'already requested' using errcode = 'P0001', hint = 'already_requested';
  end if;
  insert into public.shift_request (organization_id, department_id, shift_id, employee_id, kind,
                                    new_start_at, new_end_at, note)
  values (s.organization_id, s.department_id, s.id, me, p_kind,
          case when p_kind = 'change' then p_new_start_at end,
          case when p_kind = 'change' then p_new_end_at end,
          nullif(trim(coalesce(p_note, '')), ''))
  returning * into r;
  select release_requires_approval into approval from public.department where id = s.department_id;
  if p_kind = 'release' and not approval then
    perform private.apply_shift_request(r);
    update public.shift_request set status = 'approved', decided_at = now() where id = r.id;
    return 'approved';
  end if;
  return 'requested';
end $$;
revoke execute on function public.request_shift_change(uuid, public.shift_request_kind, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.request_shift_change(uuid, public.shift_request_kind, timestamptz, timestamptz, text) to authenticated;

-- Service role, after the app has checked the rules for a change.
create function public.decide_shift_request(p_actor uuid, p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.shift_request;
  s public.shift;
begin
  perform set_config('app.actor_id', p_actor::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_actor)::text, true);
  select * into r from public.shift_request where id = p_id for update;
  if r.id is null or not private.can_on_department('schedule.manage', r.department_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.status <> 'requested' then
    raise exception 'the request is closed' using errcode = 'P0001', hint = 'request_closed';
  end if;
  if p_approve then
    select * into s from public.shift where id = r.shift_id for update;
    if not private.swappable(s, r.employee_id) then
      raise exception 'the shift has changed' using errcode = 'P0001', hint = 'shift_changed';
    end if;
    perform private.apply_shift_request(r);
  end if;
  update public.shift_request set status = case when p_approve then 'approved'::public.open_shift_request_status
                                                 else 'rejected' end,
    decided_by = p_actor, decided_at = now(), decision_note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_id;
end $$;
revoke execute on function public.decide_shift_request(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.decide_shift_request(uuid, uuid, boolean, text) to service_role;

create function public.withdraw_shift_request(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.shift_request set status = 'withdrawn', decided_at = now()
  where id = p_id and status = 'requested' and private.is_own_employee(employee_id);
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;
revoke execute on function public.withdraw_shift_request(uuid) from public, anon;
grant execute on function public.withdraw_shift_request(uuid) to authenticated;
