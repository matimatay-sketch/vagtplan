-- "Min dag": settings for shortcuts, the bell and km from addresses, and the notification inbox.
begin;
select plan(11);

\set org1 20000000-0000-0000-0000-000000000001
\set admin_user 10000000-0000-0000-0000-000000000001
\set lise 10000000-0000-0000-0000-000000000002
\set mads_user 10000000-0000-0000-0000-000000000003
\set mads 50000000-0000-0000-0000-000000000002

select is((select quick_actions_enabled and notification_bell_enabled and not mileage_routing_enabled
           from public.organization_settings where organization_id = :'org1'),
  true, 'shortcuts and the bell are on, km from addresses is off by default');

-- Only someone who manages settings can change them.
select tests.login_as(:'mads_user');
update public.organization_settings set mileage_routing_enabled = true where organization_id = :'org1';
select tests.logout();
select is((select mileage_routing_enabled from public.organization_settings where organization_id = :'org1'),
  false, 'an employee cannot turn km from addresses on');
select tests.login_as(:'admin_user');
update public.organization_settings set mileage_routing_enabled = true where organization_id = :'org1';
select tests.logout();
select is((select mileage_routing_enabled from public.organization_settings where organization_id = :'org1'),
  true, 'the administrator can turn it on');

-- An absence request and its decision land in the bell, also without a phone.
create temp table t_ids (k text, id uuid) on commit drop;
grant all on t_ids to authenticated;
select tests.login_as(:'mads_user');
with x as (insert into public.absence (organization_id, employee_id, type_code, from_date, to_date)
  values (:'org1', :'mads', 'vacation', current_date + 40, current_date + 40) returning id)
insert into t_ids (k, id) select 'absence', id from x;
select tests.logout();
select is((select count(*)::int from public.notification where user_id = :'lise' and kind = 'absence_requested'), 1,
  'the approver gets a notification about the request');
select set_config('app.absence_system', 'on', true);
update public.absence set status = 'approved', decided_by = :'lise', decided_at = now()
where id = (select id from t_ids where k = 'absence');
select is((select payload ->> 'approved' from public.notification where user_id = :'mads_user' and kind = 'absence_decided'),
  'true', 'the employee gets a notification about the decision');

-- Each user sees only their own.
select tests.login_as(:'mads_user');
select is((select count(*)::int from public.notification where kind = 'absence_requested'), 0,
  'the employee does not see the approver''s notifications');
select is((select count(*)::int from public.notification where read_at is null), 1, 'the employee sees one unread');
update public.notification set read_at = now();
select is((select count(*)::int from public.notification where read_at is null), 1,
  'notifications are not updated directly');
select lives_ok($$select public.mark_notifications_read('20000000-0000-0000-0000-000000000001')$$,
  'the employee marks them read');
select is((select count(*)::int from public.notification where read_at is null), 0, 'none unread afterwards');
select tests.logout();
select is((select count(*)::int from public.notification where user_id = :'lise' and read_at is null), 1,
  'the approver''s notifications stay unread');

select * from finish();
rollback;
