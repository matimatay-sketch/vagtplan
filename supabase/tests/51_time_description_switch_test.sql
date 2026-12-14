-- Switching project while stamped in, and the description of a registration.
begin;
select plan(14);

\set org1 20000000-0000-0000-0000-000000000001
\set butik 30000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003
\set mads 50000000-0000-0000-0000-000000000002
\set dim c5000000-0000-0000-0000-000000000001
\set p1 c5100000-0000-0000-0000-000000000001
\set p2 c5100000-0000-0000-0000-000000000002
\set in_id c5200000-0000-0000-0000-000000000001
\set sw_id c5200000-0000-0000-0000-000000000002
\set out_id c5200000-0000-0000-0000-000000000003

insert into public.posting_dimension (id, organization_id, key, name, is_project)
values (:'dim', :'org1', 'projekt', 'Projekt', true);
insert into public.posting_value (id, organization_id, dimension_id, code, name)
values (:'p1', :'org1', :'dim', 'P1', 'Første'), (:'p2', :'org1', :'dim', 'P2', 'Andet');

select tests.login_as(:'mads_user');
select throws_ok(format($$select public.stamp(%L, gen_random_uuid(), 'switch', now())$$, :'org1'),
  'P0001', null, 'switching needs a registration that is stamped in');

select lives_ok(format($$select public.stamp(%L, %L, 'in', now() - interval '3 hours',
  jsonb_build_array(jsonb_build_object('values', jsonb_build_object(%L, %L), 'start_at', null, 'end_at', null, 'minutes', null)))$$,
  :'org1', :'in_id', :'dim', :'p1'), 'stamped in on the first project');
select throws_ok(format($$select public.stamp(%L, gen_random_uuid(), 'switch', now() - interval '1 hour')$$, :'org1'),
  'P0001', 'switching project is off', 'switching is refused while the organization has it off');
select tests.logout();
update public.organization_settings set time_switch_enabled = true where organization_id = :'org1';
select tests.login_as(:'mads_user');
select lives_ok(format($$select public.stamp(%L, %L, 'switch', now() - interval '1 hour',
  jsonb_build_array(jsonb_build_object('values', jsonb_build_object(%L, %L))))$$,
  :'org1', :'sw_id', :'dim', :'p2'), 'switched to the second project');

select is((select jsonb_array_length(posting_allocations) from public.time_entry where client_id = :'in_id'),
  2, 'two rows: the time so far and the rest');
select is((select (r -> 'values' ->> :'dim', (r ->> 'end_at')::timestamptz - (r ->> 'start_at')::timestamptz)::text
           from public.time_entry t, jsonb_array_elements(t.posting_allocations) r
           where t.client_id = :'in_id' and r ->> 'end_at' is not null),
  format('(%s,02:00:00)', :'p1'), 'the first two hours are on the first project');
select is((select r -> 'values' ->> :'dim' from public.time_entry t, jsonb_array_elements(t.posting_allocations) r
           where t.client_id = :'in_id' and r ->> 'start_at' is null),
  :'p2', 'the rest is on the second project');

-- A replay from the offline queue changes nothing.
select is(public.stamp(:'org1', :'sw_id', 'switch', now() - interval '1 hour',
            jsonb_build_array(jsonb_build_object('values', jsonb_build_object(:'dim', :'p2')))),
  (select id from public.time_entry where client_id = :'in_id'), 'a replay returns the same registration');
select is((select jsonb_array_length(posting_allocations) from public.time_entry where client_id = :'in_id'),
  2, 'and adds no rows');

-- Stamping out with the stamp-in posting keeps the switched rows.
select lives_ok(format($$select public.stamp(%L, %L, 'out', now(),
  jsonb_build_array(jsonb_build_object('values', jsonb_build_object(%L, %L), 'start_at', null, 'end_at', null, 'minutes', null)))$$,
  :'org1', :'out_id', :'dim', :'p1'), 'stamped out');
select is((select jsonb_array_length(posting_allocations) from public.time_entry where client_id = :'in_id'),
  2, 'the switched rows are kept at stamp-out');

-- A switch within a minute of the last one replaces the values (no span of seconds).
select lives_ok(format($$select public.stamp(%L, gen_random_uuid(), 'in', now() + interval '1 minute')$$, :'org1'),
  'stamped in again');
select public.stamp(:'org1', gen_random_uuid(), 'switch', now() + interval '1 minute',
  jsonb_build_array(jsonb_build_object('values', jsonb_build_object(:'dim', :'p2'))));
select is((select jsonb_array_length(posting_allocations) from public.time_entry
           where status = 'open' and employee_id = :'mads'),
  1, 'a switch in the first minute only changes the values');

-- The employee describes the work on the own registration.
update public.time_entry set description = 'Opsætning hos kunden' where client_id = :'in_id';
select is((select description from public.time_entry where client_id = :'in_id'),
  'Opsætning hos kunden', 'the employee saves a description');
select tests.logout();

select * from finish();
rollback;
