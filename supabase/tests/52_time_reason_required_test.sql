-- The written reason for deviating time is optional unless the organization turns it on.
begin;
select plan(3);

\set org1 20000000-0000-0000-0000-000000000001
\set admin_user 10000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003

select is((select time_reason_required from public.organization_settings where organization_id = :'org1'),
  false, 'a written reason is not required by default');

-- Only someone who manages settings can turn it on.
select tests.login_as(:'mads_user');
update public.organization_settings set time_reason_required = true where organization_id = :'org1';
select tests.logout();
select is((select time_reason_required from public.organization_settings where organization_id = :'org1'),
  false, 'an employee cannot turn it on');

select tests.login_as(:'admin_user');
update public.organization_settings set time_reason_required = true where organization_id = :'org1';
select tests.logout();
select is((select time_reason_required from public.organization_settings where organization_id = :'org1'),
  true, 'the administrator can turn it on');

select * from finish();
rollback;
