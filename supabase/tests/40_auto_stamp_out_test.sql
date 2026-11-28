-- Automatic stamp-out of registrations left open.
begin;
select plan(6);

\set org1 20000000-0000-0000-0000-000000000001
\set butik 30000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003
\set mads 50000000-0000-0000-0000-000000000002

-- Open for 20 hours, without a shift; and one with a shift that ended after 8 hours.
insert into public.time_entry (id, organization_id, employee_id, department_id, start_at, source, status)
values ('b0000000-0000-0000-0000-000000000001', :'org1', :'mads', :'butik', now() - interval '40 hours', 'stamp', 'open');

select is(public.run_auto_stamp_out(), 0, 'nothing happens while the setting is off');

update public.organization_settings set auto_stamp_out_hours = 15 where organization_id = :'org1';
select is(public.run_auto_stamp_out(), 1, 'with 15 hours the registration is closed');
select is((select (end_at - start_at, status::text, auto_closed) from public.time_entry
           where id = 'b0000000-0000-0000-0000-000000000001')::text,
  '(15:00:00,pending,t)', 'at the start plus the limit, waiting for approval and marked');

-- The planned end wins when it is within the limit.
select set_config('app.publishing', 'on', true);
insert into public.shift (id, organization_id, department_id, employee_id, start_at, end_at, status, published, published_at)
values ('b1000000-0000-0000-0000-000000000001', :'org1', :'butik', :'mads', now() - interval '20 hours', now() - interval '12 hours',
  'published', jsonb_build_object('employee_id', :'mads', 'start_at', now() - interval '20 hours', 'end_at', now() - interval '12 hours', 'breaks', '[]'::jsonb), now());
select set_config('app.publishing', 'off', true);
insert into public.time_entry (id, organization_id, employee_id, department_id, shift_id, start_at, source, status)
values ('b0000000-0000-0000-0000-000000000002', :'org1', :'mads', :'butik', 'b1000000-0000-0000-0000-000000000001',
        now() - interval '20 hours', 'stamp', 'open');

-- Stamping in closes it first, so the new stamp is not refused.
select tests.login_as(:'mads_user');
select lives_ok(format($$select public.stamp(%L, 'b2000000-0000-0000-0000-000000000001', 'in', now())$$, :'org1'),
  'stamping in after a forgotten stamp-out works');
select tests.logout();
select is((select end_at - start_at from public.time_entry where id = 'b0000000-0000-0000-0000-000000000002'),
  interval '8 hours', 'the forgotten one ends at the planned end');
select is((select status::text from public.time_entry where client_id = 'b2000000-0000-0000-0000-000000000001'),
  'open', 'and the new one is open');

select * from finish();
rollback;
