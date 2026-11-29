-- Hour balances ("Timesaldi"): accounts such as afspadsering or flex, in
-- minutes. A balance is
--   earned   time-off minutes on the latest pay runs with one of the account's pay codes,
--   + adjustments (hour_posting, insert-only, absence.manage),
--   - used   approved absence of the account's absence type (1/5 of the weekly norm per day).
-- The app adds it up (hourBalance); nothing here holds a running total.

create table public.hour_account (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  code text not null check (code ~ '^[a-z_]{1,40}$'),
  name text not null check (length(trim(name)) between 1 and 80),
  pay_codes text[] not null default '{}',
  absence_type text check (absence_type is null or absence_type ~ '^[a-z_]+$'),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (organization_id, id)
);
create unique index hour_account_code_idx on public.hour_account (organization_id, code) where archived_at is null;
create trigger hour_account_audit after insert or update or delete on public.hour_account
  for each row execute function private.audit_row();
create trigger hour_account_org_immutable before update on public.hour_account
  for each row execute function private.forbid_org_change();
alter table public.hour_account enable row level security;
create policy hour_account_select on public.hour_account for select to authenticated
  using (private.is_member(organization_id));
create policy hour_account_insert on public.hour_account for insert to authenticated
  with check (private.has_org_permission(organization_id, 'settings.manage'));
create policy hour_account_update on public.hour_account for update to authenticated
  using (private.has_org_permission(organization_id, 'settings.manage'))
  with check (private.has_org_permission(organization_id, 'settings.manage'));

create table public.hour_posting (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  employee_id uuid not null,
  account_id uuid not null,
  minutes integer not null check (minutes <> 0 and abs(minutes) <= 100000),
  posted_on date not null default current_date,
  note text not null check (length(trim(note)) between 1 and 500),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employee (organization_id, id),
  foreign key (organization_id, account_id) references public.hour_account (organization_id, id)
);
create index hour_posting_employee_idx on public.hour_posting (employee_id, account_id);
create trigger hour_posting_audit after insert or update or delete on public.hour_posting
  for each row execute function private.audit_row();
alter table public.hour_posting enable row level security;
-- Like leave balances: the employee and the absence roles.
create policy hour_posting_select on public.hour_posting for select to authenticated
  using (private.is_own_employee(employee_id) or private.is_time_approver(employee_id)
         or private.can_on_employee('absence.view', employee_id)
         or private.can_on_employee('absence.manage', employee_id)
         or private.can_on_employee('absence.approve', employee_id));
-- Insert-only: a wrong adjustment is corrected by a new one.
create policy hour_posting_insert on public.hour_posting for insert to authenticated
  with check (private.can_on_employee('absence.manage', employee_id) and created_by = (select auth.uid()));
