-- Voluntary extra work is set by the employee.
begin;
select plan(3);

\set mads_user 10000000-0000-0000-0000-000000000003
\set mads 50000000-0000-0000-0000-000000000002

select tests.login_as(:'mads_user');
select lives_ok($$select public.set_extra_work(true, 600)$$, 'the employee offers extra work');
select tests.logout();
select is((select (wants_extra_work, extra_work_max_minutes)::text from public.employee where id = :'mads'),
  '(t,600)', 'with at most 10 extra hours a week');

select tests.login_as(:'mads_user');
select public.set_extra_work(false, 600);
select tests.logout();
select is((select extra_work_max_minutes from public.employee where id = :'mads'), null::integer,
  'turning it off clears the hours');

select * from finish();
rollback;
