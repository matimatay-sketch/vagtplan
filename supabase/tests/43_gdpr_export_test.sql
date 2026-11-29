-- GDPR export: own data, or employees.manage.
begin;
select plan(4);

\set mads_user 10000000-0000-0000-0000-000000000003
\set ida_user 10000000-0000-0000-0000-000000000004
\set admin 10000000-0000-0000-0000-000000000001
\set mads 50000000-0000-0000-0000-000000000002

select tests.login_as(:'mads_user');
select is((public.employee_data_export(:'mads') -> 'employee' ->> 'first_name'), 'Mads', 'an employee takes out their own data');
select tests.logout();

select tests.login_as(:'ida_user');
select throws_ok(format($$select public.employee_data_export(%L)$$, :'mads'), '42501', null, 'but not a colleague''s');
select tests.logout();

select tests.login_as(:'admin');
select is(jsonb_typeof(public.employee_data_export(:'mads') -> 'contracts'), 'array', 'an administrator takes out an employee''s data');
select is((public.employee_data_export(:'mads') ->> 'login_email'), 'medarbejder@demo.dk', 'with the login e-mail');
select tests.logout();

select * from finish();
rollback;
