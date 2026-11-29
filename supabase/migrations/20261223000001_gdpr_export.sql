-- GDPR: all data the company holds about one employee, as one JSON document.
-- The employee may take out their own (right of access); employees.manage may
-- take out anyone's they manage. Messages are included only when written by
-- the employee (others' messages are the others' data).

create function public.employee_data_export(p_employee_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  e public.employee;
  uid uuid;
begin
  select * into e from public.employee where id = p_employee_id;
  if e.id is null or not (private.is_self(e.id) or private.can_on_employee('employees.manage', e.id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  uid := e.user_id;
  return jsonb_build_object(
    'exported_at', now(),
    'organization', (select to_jsonb(o) - 'id' from public.organization o where o.id = e.organization_id),
    'employee', to_jsonb(e),
    'login_email', (select u.email from auth.users u where u.id = uid),
    'departments', coalesce((select jsonb_agg(to_jsonb(x)) from public.employee_department x where x.employee_id = e.id), '[]'),
    'contracts', coalesce((select jsonb_agg(to_jsonb(x) order by x.valid_from) from public.contract x where x.employee_id = e.id), '[]'),
    'competences', coalesce((select jsonb_agg(to_jsonb(x)) from public.employee_competence x where x.employee_id = e.id), '[]'),
    'shifts', coalesce((select jsonb_agg(to_jsonb(x) - 'published' order by x.start_at) from public.shift x where x.employee_id = e.id), '[]'),
    'availability', coalesce((select jsonb_agg(to_jsonb(x) order by x.date) from public.availability x where x.employee_id = e.id), '[]'),
    'time_entries', coalesce((select jsonb_agg(to_jsonb(x) order by x.start_at) from public.time_entry x where x.employee_id = e.id), '[]'),
    'absences', coalesce((select jsonb_agg(to_jsonb(x) order by x.from_date) from public.absence x where x.employee_id = e.id), '[]'),
    'leave_postings', coalesce((select jsonb_agg(to_jsonb(x)) from public.leave_posting x where x.employee_id = e.id), '[]'),
    'mileage_trips', coalesce((select jsonb_agg(to_jsonb(x)) from public.mileage_trip x where x.employee_id = e.id), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(x)) from public.expense x where x.employee_id = e.id), '[]'),
    'pay_lines', coalesce((select jsonb_agg(to_jsonb(x)) from public.pay_line x where x.employee_id = e.id), '[]'),
    'shift_requests', coalesce((select jsonb_agg(to_jsonb(x)) from public.shift_request x where x.employee_id = e.id), '[]'),
    'open_shift_requests', coalesce((select jsonb_agg(to_jsonb(x)) from public.open_shift_request x where x.employee_id = e.id), '[]'),
    'cancellations', coalesce((select jsonb_agg(to_jsonb(x)) from public.shift_cancellation x where x.employee_id = e.id), '[]'),
    'messages_written', coalesce((select jsonb_agg(jsonb_build_object('sent_at', m.created_at, 'kind', m.kind, 'body', m.body) order by m.created_at)
                                  from public.message m where uid is not null and m.sender_id = uid
                                    and m.organization_id = e.organization_id), '[]')
  );
end $$;
revoke execute on function public.employee_data_export(uuid) from public, anon;
grant execute on function public.employee_data_export(uuid) to authenticated;
