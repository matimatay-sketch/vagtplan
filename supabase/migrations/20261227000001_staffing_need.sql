-- Staffing need: how many must be on duty in a window on a weekday, per
-- department (Copenhagen time; an end not after the start runs past
-- midnight). The schedule shows where the plan falls short (staffingFor).

create table public.staffing_need (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  department_id uuid not null,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  required smallint not null check (required between 1 and 200),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  foreign key (organization_id, department_id) references public.department (organization_id, id),
  check (start_time <> end_time)
);
create index staffing_need_dept_idx on public.staffing_need (department_id) where archived_at is null;
create trigger staffing_need_audit after insert or update or delete on public.staffing_need
  for each row execute function private.audit_row();
create trigger staffing_need_org_immutable before update on public.staffing_need
  for each row execute function private.forbid_org_change();
alter table public.staffing_need enable row level security;
create policy staffing_need_select on public.staffing_need for select to authenticated
  using (private.can_on_department('schedule.view', department_id)
         or private.can_on_department('schedule.manage', department_id));
create policy staffing_need_insert on public.staffing_need for insert to authenticated
  with check (private.can_on_department('schedule.manage', department_id));
create policy staffing_need_update on public.staffing_need for update to authenticated
  using (private.can_on_department('schedule.manage', department_id))
  with check (private.can_on_department('schedule.manage', department_id));
