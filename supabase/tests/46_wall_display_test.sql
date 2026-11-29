-- Wall display links per department.
begin;
select plan(6);

\set butik 30000000-0000-0000-0000-000000000001
\set lise 10000000-0000-0000-0000-000000000002
\set mads_user 10000000-0000-0000-0000-000000000003

select tests.login_as(:'mads_user');
select throws_ok($$select public.create_wall_display('30000000-0000-0000-0000-000000000001', 'Personalerum')$$,
  '42501', null, 'an employee cannot make a screen link');
select tests.logout();

select tests.login_as(:'lise');
create temp table t as select public.create_wall_display(:'butik', 'Personalerum') as token;
grant select on t to authenticated;
select is((select length(token) from t), 48, 'the leader gets a token once');
select is((select count(*)::int from public.wall_display), 1, 'and sees the screen');
select tests.logout();

select is((select department_name from public.wall_display_lookup((select token from t))), 'Butik',
  'the token opens the department');

select tests.login_as(:'lise');
select lives_ok($$select public.end_wall_display((select id from public.wall_display limit 1))$$, 'the leader stops it');
select tests.logout();
select is((select count(*)::int from public.wall_display_lookup((select token from t))), 0, 'and the link no longer works');

select * from finish();
rollback;
