-- Two-step login per permission profile, and password rules.
begin;
select plan(6);

\set org1 20000000-0000-0000-0000-000000000001
\set lise 10000000-0000-0000-0000-000000000002

update public.permission_profile set requires_mfa = true
where id = (select profile_id from public.membership where user_id = :'lise' and organization_id = :'org1');

-- Signed in with only a password (aal1).
select set_config('request.jwt.claims', json_build_object('sub', :'lise', 'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select is(public.my_mfa_required(), true, 'the leader must use two-step login');
select is((select count(*)::int from public.my_permissions(:'org1')), 0, 'without it the profile grants nothing');
select is(private.has_org_permission(:'org1', 'schedule.manage') or private.can_on_department('schedule.manage', '30000000-0000-0000-0000-000000000001'),
  false, 'and RLS sees no rights');
reset role;

-- After the second step (aal2).
select set_config('request.jwt.claims', json_build_object('sub', :'lise', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select ok((select count(*)::int from public.my_permissions(:'org1')) > 0, 'with it the rights are back');
reset role;

update public.organization_settings set password_min_length = 14, password_require_mixed = false where organization_id = :'org1';
select tests.login_as(:'lise');
select is((select min_length from public.my_password_policy()), 14, 'the company''s minimum length');
select is((select require_mixed from public.my_password_policy()), false, 'and whether letters and digits are needed');
select tests.logout();

select * from finish();
rollback;
