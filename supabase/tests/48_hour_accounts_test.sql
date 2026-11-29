-- Hour accounts and adjustments.
begin;
select plan(6);

\set org1 20000000-0000-0000-0000-000000000001
\set admin 10000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003
\set ida_user 10000000-0000-0000-0000-000000000004
\set mads 50000000-0000-0000-0000-000000000002

select tests.login_as(:'admin');
select lives_ok(format($$insert into public.hour_account (id, organization_id, code, name, pay_codes)
  values ('e0000000-0000-0000-0000-000000000001', %L, 'afspadsering', 'Afspadsering', '{AFSP}')$$, :'org1'),
  'the administrator makes an account');
select lives_ok(format($$insert into public.hour_posting (organization_id, employee_id, account_id, minutes, note)
  values (%L, %L, 'e0000000-0000-0000-0000-000000000001', 450, 'Overført fra gammelt system')$$, :'org1', :'mads'),
  'and adjusts an employee''s balance');
update public.hour_posting set minutes = 1;
select is((select minutes from public.hour_posting), 450, 'adjustments cannot be changed');
select tests.logout();

select tests.login_as(:'mads_user');
select is((select sum(minutes)::int from public.hour_posting), 450, 'the employee sees their own');
select throws_ok(format($$insert into public.hour_posting (organization_id, employee_id, account_id, minutes, note)
  values (%L, %L, 'e0000000-0000-0000-0000-000000000001', 600, 'Selv')$$, :'org1', :'mads'),
  '42501', null, 'but cannot adjust it');
select tests.logout();

select tests.login_as(:'ida_user');
select is((select count(*)::int from public.hour_posting), 0, 'a colleague sees nothing');
select tests.logout();

select * from finish();
rollback;
