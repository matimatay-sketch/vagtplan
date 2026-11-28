-- Lock registrations before a date (Opsætning): no registration may be created
-- or changed with a start before organization_settings.time_locked_before
-- (local date). Approval and other system work (app.time_system) is not
-- stopped. A closed pay period already locks its own registrations; this lock
-- is for the time before the company starts in Turnus, or a period handed over.

alter table public.organization_settings add column time_locked_before date;

create function private.time_entry_lock_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  locked date;
begin
  if coalesce(current_setting('app.time_system', true), '') = 'on' then return new; end if;
  select s.time_locked_before into locked from public.organization_settings s
  where s.organization_id = new.organization_id;
  if locked is null then return new; end if;
  if (new.start_at at time zone 'Europe/Copenhagen')::date < locked
     or (tg_op = 'UPDATE' and (old.start_at at time zone 'Europe/Copenhagen')::date < locked) then
    raise exception 'registrations before % are locked', locked using errcode = 'P0001', hint = 'time_locked';
  end if;
  return new;
end $$;
create trigger time_entry_lock_guard before insert or update on public.time_entry
  for each row execute function private.time_entry_lock_guard();
