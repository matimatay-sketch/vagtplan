-- Staffing need per department.
begin;
select plan(4);

\set org1 20000000-0000-0000-0000-000000000001
\set butik 30000000-0000-0000-0000-000000000001
\set lise 10000000-0000-0000-0000-000000000002
\set mads_user 10000000-0000-0000-0000-000000000003

select tests.login_as(:'lise');
select lives_ok(format($$insert into public.staffing_need (organization_id, department_id, weekday, start_time, end_time, required)
  values (%L, %L, 1, '08:00', '16:00', 2)$$, :'org1', :'butik'), 'the leader sets a need for the department');
select throws_ok(format($$insert into public.staffing_need (organization_id, department_id, weekday, start_time, end_time, required)
  values (%L, %L, 8, '08:00', '16:00', 2)$$, :'org1', :'butik'), '23514', null, 'the weekday is 1–7');
select tests.logout();

select tests.login_as(:'mads_user');
select throws_ok(format($$insert into public.staffing_need (organization_id, department_id, weekday, start_time, end_time, required)
  values (%L, %L, 2, '08:00', '16:00', 2)$$, :'org1', :'butik'), '42501', null, 'an employee cannot');
select is((select count(*)::int from public.staffing_need), 0, 'nor see it without schedule rights');
select tests.logout();

select * from finish();
rollback;
