-- Wall display ("Vægskærm"): a screen in the staff room showing a department's
-- published shifts for today or the week, without a login. The secret token in
-- the link is the only credential; only its hash is kept (like calendar_feed).
-- Managed by schedule.manage on the department, stopped with end_wall_display.

create table public.wall_display (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organization (id),
  department_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  token_hash text not null unique,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  foreign key (organization_id, department_id) references public.department (organization_id, id)
);
create index wall_display_dept_idx on public.wall_display (department_id) where archived_at is null;
create trigger wall_display_audit after insert or update or delete on public.wall_display
  for each row execute function private.audit_row();
create trigger wall_display_org_immutable before update on public.wall_display
  for each row execute function private.forbid_org_change();
alter table public.wall_display enable row level security;
create policy wall_display_select on public.wall_display for select to authenticated
  using (private.can_on_department('schedule.manage', department_id));

-- A new screen link; the token is returned once.
create function public.create_wall_display(p_department_id uuid, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  org uuid;
  token text;
begin
  select organization_id into org from public.department where id = p_department_id and archived_at is null;
  if org is null or not private.can_on_department('schedule.manage', p_department_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.wall_display (organization_id, department_id, name, token_hash, created_by)
  values (org, p_department_id, trim(p_name), encode(extensions.digest(token, 'sha256'), 'hex'), (select auth.uid()));
  return token;
end $$;
revoke execute on function public.create_wall_display(uuid, text) from public, anon;
grant execute on function public.create_wall_display(uuid, text) to authenticated;

create function public.end_wall_display(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.wall_display set archived_at = now()
  where id = p_id and archived_at is null and private.can_on_department('schedule.manage', department_id);
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;
revoke execute on function public.end_wall_display(uuid) from public, anon;
grant execute on function public.end_wall_display(uuid) to authenticated;

-- Server side: what a token opens (nothing once stopped, or when the department
-- or organization is closed).
create function public.wall_display_lookup(p_token text)
returns table (organization_id uuid, department_id uuid, department_name text, timezone text)
language sql stable security definer set search_path = '' as $$
  select w.organization_id, w.department_id, d.name, o.timezone
  from public.wall_display w
  join public.department d on d.id = w.department_id and d.archived_at is null
  join public.organization o on o.id = w.organization_id and o.archived_at is null
  where w.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and w.archived_at is null;
$$;
revoke execute on function public.wall_display_lookup(text) from public, anon, authenticated;
grant execute on function public.wall_display_lookup(text) to service_role;
