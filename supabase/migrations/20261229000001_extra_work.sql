-- Voluntary extra work: the employee says they would like more shifts, and
-- how many extra hours a week at most. The schedule shows it to the planner.
-- Set by the employee only (set_extra_work), like show_celebrations.

alter table public.employee
  add column wants_extra_work boolean not null default false,
  add column extra_work_max_minutes integer check (extra_work_max_minutes is null or extra_work_max_minutes between 30 and 3000);

create function public.set_extra_work(p_wants boolean, p_max_minutes integer default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.employee
  set wants_extra_work = p_wants,
      extra_work_max_minutes = case when p_wants then p_max_minutes end
  where user_id = (select auth.uid()) and archived_at is null;
end $$;
revoke execute on function public.set_extra_work(boolean, integer) from public, anon;
grant execute on function public.set_extra_work(boolean, integer) to authenticated;
