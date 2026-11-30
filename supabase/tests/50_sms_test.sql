-- SMS queued with push, only when the company and the user want it.
begin;
select plan(7);

\set org1 20000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003
\set mads 50000000-0000-0000-0000-000000000002
\set lise 10000000-0000-0000-0000-000000000002

update public.employee set phone = '12345678' where id = :'mads';

select private.queue_push(:'org1', :'mads_user', 'message', '{}'::jsonb);
select is((select count(*)::int from public.sms_outbox), 0, 'nothing while SMS is off for the company');

update public.organization_settings set sms_enabled = true where organization_id = :'org1';
select private.queue_push(:'org1', :'mads_user', 'message', '{}'::jsonb);
select is((select count(*)::int from public.sms_outbox where kind = 'message'), 1, 'a message is queued as SMS');
select private.queue_push(:'org1', :'mads_user', 'absence_decided', '{}'::jsonb);
select is((select count(*)::int from public.sms_outbox), 1, 'absence is not an SMS kind');

select tests.login_as(:'mads_user');
select public.set_sms_preferences(:'org1', true, false);
select tests.logout();
select private.queue_push(:'org1', :'mads_user', 'message', '{}'::jsonb);
select is((select count(*)::int from public.sms_outbox), 1, 'the employee can turn message SMS off');
select private.queue_push(:'org1', :'mads_user', 'schedule', '{}'::jsonb);
select is((select count(*)::int from public.sms_outbox where kind = 'schedule'), 1, 'and still get shift SMS');

select tests.login_as(:'mads_user');
select throws_ok(format($$select public.log_login_sms(%L)$$, :'mads'), '42501', null, 'an employee cannot send login SMS');
select is((select count(*)::int from public.sms_outbox), 0, 'nor read the outbox');
select tests.logout();

select * from finish();
rollback;
