-- Releasing an own shift and asking for other times.
begin;
select plan(10);

\set org1 20000000-0000-0000-0000-000000000001
\set butik 30000000-0000-0000-0000-000000000001
\set lise 10000000-0000-0000-0000-000000000002
\set mads_user 10000000-0000-0000-0000-000000000003
\set ida_user 10000000-0000-0000-0000-000000000004
\set mads 50000000-0000-0000-0000-000000000002

select set_config('app.publishing', 'on', true);
insert into public.shift (id, organization_id, department_id, employee_id, start_at, end_at, status, published, published_at, breaks)
values
  ('c0000000-0000-0000-0000-000000000001', :'org1', :'butik', :'mads', now() + interval '5 days', now() + interval '5 days 8 hours', 'published',
   jsonb_build_object('employee_id', :'mads', 'start_at', now() + interval '5 days', 'end_at', now() + interval '5 days 8 hours', 'breaks', '[]'::jsonb), now(), '[]'),
  ('c0000000-0000-0000-0000-000000000002', :'org1', :'butik', :'mads', now() + interval '6 days', now() + interval '6 days 8 hours', 'published',
   jsonb_build_object('employee_id', :'mads', 'start_at', now() + interval '6 days', 'end_at', now() + interval '6 days 8 hours', 'breaks', '[]'::jsonb), now(), '[]');
select set_config('app.publishing', 'off', true);

select tests.login_as(:'ida_user');
select throws_ok($$select public.request_shift_change('c0000000-0000-0000-0000-000000000001', 'release')$$,
  'P0001', null, 'only the shift''s own employee can release it');
select tests.logout();

select tests.login_as(:'mads_user');
select is(public.request_shift_change('c0000000-0000-0000-0000-000000000001', 'release'), 'requested',
  'with approval (the default) a release is a request');
select throws_ok($$select public.request_shift_change('c0000000-0000-0000-0000-000000000001', 'release')$$,
  'P0001', null, 'one open request per shift');
select throws_ok($$select public.request_shift_change('c0000000-0000-0000-0000-000000000002', 'change', now() + interval '6 days', now() + interval '6 days 4 hours', ' ')$$,
  '23514', null, 'a change needs a reason');
select is(public.request_shift_change('c0000000-0000-0000-0000-000000000002', 'change',
  now() + interval '6 days', now() + interval '6 days 4 hours', 'Tandlæge'), 'requested', 'a change request with a reason');
select tests.logout();

select lives_ok(format($$select public.decide_shift_request(%L, (select id from public.shift_request where kind = 'release'), true)$$, :'lise'),
  'the leader approves the release');
select is((select (employee_id is null and published ->> 'employee_id' is null) from public.shift where id = 'c0000000-0000-0000-0000-000000000001'),
  true, 'the shift is open');
select lives_ok(format($$select public.decide_shift_request(%L, (select id from public.shift_request where kind = 'change'), true)$$, :'lise'),
  'and the change');
select is((select end_at - start_at from public.shift where id = 'c0000000-0000-0000-0000-000000000002'),
  interval '4 hours', 'the shift has the new times');

-- Too close to the start.
update public.organization_settings set release_min_days = 10 where organization_id = :'org1';
select set_config('app.publishing', 'on', true);
insert into public.shift (id, organization_id, department_id, employee_id, start_at, end_at, status, published, published_at)
values ('c0000000-0000-0000-0000-000000000003', :'org1', :'butik', :'mads', now() + interval '3 days', now() + interval '3 days 8 hours', 'published',
   jsonb_build_object('employee_id', :'mads', 'start_at', now() + interval '3 days', 'end_at', now() + interval '3 days 8 hours', 'breaks', '[]'::jsonb), now());
select set_config('app.publishing', 'off', true);
select tests.login_as(:'mads_user');
select throws_ok($$select public.request_shift_change('c0000000-0000-0000-0000-000000000003', 'release')$$,
  'P0001', null, 'a shift cannot be released closer to the start than the company allows');
select tests.logout();

select * from finish();
rollback;
