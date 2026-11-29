-- Two-step login and password rules.
--
-- permission_profile.requires_mfa: users with the profile must sign in with a
-- second step (an authenticator app, TOTP). Until they have, their profile
-- grants nothing: permission_scope returns null, so RLS and every RPC that
-- checks a permission treat them as a member without rights. They still see
-- their own data (is_self paths), and the app sends them to /totrin.
-- Calls made by the service role with forged claims (decide_*, take_open_shift)
-- carry no aal and are not affected: the app has already checked the actor.
--
-- organization_settings.password_min_length / password_require_mixed: rules
-- for a password the user sets on Profil (the strictest over the user's
-- companies, my_password_policy).

alter table public.permission_profile add column requires_mfa boolean not null default false;

alter table public.organization_settings
  add column password_min_length integer not null default 10 check (password_min_length between 8 and 64),
  add column password_require_mixed boolean not null default true;

-- True when the current session satisfies the profile's two-step requirement.
create function private.mfa_satisfied(requires boolean) returns boolean
language sql stable set search_path = '' as $$
  select not requires
    or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal2') = 'aal2';
$$;

create or replace function private.permission_scope(org uuid, perm text)
returns public.permission_scope language sql stable security definer set search_path = '' as $$
  select max(g.scope)
  from public.membership m
  join public.organization o on o.id = m.organization_id and o.archived_at is null
  join public.permission_profile p on p.id = m.profile_id
  join public.permission_grant g on g.profile_id = m.profile_id
  where m.organization_id = org and m.user_id = (select auth.uid()) and g.permission = perm
    and private.mfa_satisfied(p.requires_mfa);
$$;

create or replace function public.my_permissions(org uuid)
returns table (permission text, scope public.permission_scope)
language sql stable security definer set search_path = '' as $$
  select g.permission, max(g.scope)
  from public.membership m
  join public.organization o on o.id = m.organization_id and o.archived_at is null
  join public.permission_profile p on p.id = m.profile_id
  join public.permission_grant g on g.profile_id = m.profile_id
  where m.organization_id = org and m.user_id = (select auth.uid())
    and private.mfa_satisfied(p.requires_mfa)
  group by g.permission;
$$;

-- Whether the current user must use two-step login in any of their companies.
create function public.my_mfa_required() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membership m
    join public.organization o on o.id = m.organization_id and o.archived_at is null
    join public.permission_profile p on p.id = m.profile_id
    where m.user_id = (select auth.uid()) and p.requires_mfa
  );
$$;
revoke execute on function public.my_mfa_required() from public, anon;
grant execute on function public.my_mfa_required() to authenticated;

-- The strictest password rules over the user's companies.
create function public.my_password_policy()
returns table (min_length integer, require_mixed boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(max(s.password_min_length), 10), coalesce(bool_or(s.password_require_mixed), true)
  from public.membership m
  join public.organization_settings s on s.organization_id = m.organization_id
  where m.user_id = (select auth.uid());
$$;
revoke execute on function public.my_password_policy() from public, anon;
grant execute on function public.my_password_policy() to authenticated;
