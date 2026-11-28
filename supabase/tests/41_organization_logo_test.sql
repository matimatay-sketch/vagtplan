-- Company logo: only settings.manage may upload it.
begin;
select plan(3);

\set org1 20000000-0000-0000-0000-000000000001
\set admin 10000000-0000-0000-0000-000000000001
\set mads_user 10000000-0000-0000-0000-000000000003

select tests.login_as(:'mads_user');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('logos', '%s/logo.png', auth.uid())$$, :'org1'),
  '42501', null, 'an employee cannot upload the logo');
select tests.logout();

select tests.login_as(:'admin');
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('logos', '%s/logo.png', auth.uid())$$, :'org1'),
  'an administrator can');
select throws_ok($$insert into storage.objects (bucket_id, name, owner) values ('logos', '20000000-0000-0000-0000-0000000000ff/logo.png', auth.uid())$$,
  '42501', null, 'but not into another company''s folder');
select tests.logout();

select * from finish();
rollback;
