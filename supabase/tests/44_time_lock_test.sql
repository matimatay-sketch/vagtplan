-- Registrations before the lock date cannot be created or changed.
begin;
select plan(3);

\set org1 20000000-0000-0000-0000-000000000001
\set butik 30000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003
\set mads 50000000-0000-0000-0000-000000000002

update public.organization_settings set time_locked_before = current_date - 10 where organization_id = :'org1';

select tests.login_as(:'mads_user');
select throws_ok(format($$insert into public.time_entry (organization_id, employee_id, department_id, start_at, end_at, source, status)
  values (%L, %L, %L, now() - interval '20 days', now() - interval '20 days' + interval '1 hour', 'manual', 'pending')$$, :'org1', :'mads', :'butik'),
  'P0001', null, 'a registration before the lock date is refused');
select lives_ok(format($$insert into public.time_entry (organization_id, employee_id, department_id, start_at, end_at, source, status)
  values (%L, %L, %L, now() - interval '5 days', now() - interval '5 days' + interval '1 hour', 'manual', 'pending')$$, :'org1', :'mads', :'butik'),
  'after it they work as before');
select throws_ok(format($$update public.time_entry set start_at = now() - interval '30 days' where employee_id = %L and start_at > now() - interval '6 days'$$, :'mads'),
  'P0001', null, 'and cannot be moved back before it');
select tests.logout();

select * from finish();
rollback;
