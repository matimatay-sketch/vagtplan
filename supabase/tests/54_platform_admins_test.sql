-- Platform administrators are added and removed on a page instead of with SQL.
begin;
select plan(11);

\set platform 10000000-0000-0000-0000-000000000009
\set admin_user 10000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003

-- A customer administrator cannot see or change platform administrators.
select tests.login_as(:'admin_user');
select throws_ok($$select * from public.platform_admins()$$, '42501', null,
  'a customer administrator cannot list platform administrators');
select throws_ok($$select public.platform_add_admin('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'nor make themselves platform administrator');
select tests.logout();

-- The platform administrator adds the administrator.
select tests.login_as(:'platform');
select is((select count(*)::int from public.platform_admins()), 1, 'one platform administrator to begin with');
select lives_ok($$select public.platform_add_admin('10000000-0000-0000-0000-000000000001')$$,
  'the platform administrator adds another');
select lives_ok($$select public.platform_add_admin('10000000-0000-0000-0000-000000000001')$$,
  'adding someone twice is harmless');
select is((select added_by_email from public.platform_admins() where user_id = :'admin_user'), 'platform@demo.dk',
  'who added them is shown');
select throws_ok($$select public.platform_remove_admin('10000000-0000-0000-0000-000000000009')$$, '22023', null,
  'nobody removes themselves');
select tests.logout();

-- The new one has access; once removed, it is gone, but kept in the table.
select tests.login_as(:'admin_user');
select ok(public.is_platform_admin(), 'the added user is a platform administrator');
select lives_ok($$select public.platform_remove_admin('10000000-0000-0000-0000-000000000009')$$,
  'they can remove the other one');
select tests.logout();
select tests.login_as(:'platform');
select ok(not public.is_platform_admin(), 'the removed one has lost access');
select tests.logout();
select is((select count(*)::int from public.platform_admin
           where user_id = :'platform' and revoked_at is not null and revoked_by = :'admin_user'),
  1, 'the removal is kept with who did it');

select * from finish();
rollback;
