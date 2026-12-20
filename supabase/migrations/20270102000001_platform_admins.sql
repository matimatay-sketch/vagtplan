-- Platform administrators are managed on /platform/administratorer instead
-- of with SQL. Removing one sets revoked_at (never deleted); adding them again
-- clears it. Every change is audited. Nobody can remove themselves, so there
-- is always at least one platform administrator.

alter table public.platform_admin
  add column added_by uuid references auth.users (id),
  add column revoked_at timestamptz,
  add column revoked_by uuid references auth.users (id);

create trigger platform_admin_audit after insert or update or delete on public.platform_admin
  for each row execute function private.audit_row();

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admin
                 where user_id = (select auth.uid()) and revoked_at is null);
$$;

-- The current platform administrators, for the page.
create function public.platform_admins()
returns table (user_id uuid, email text, created_at timestamptz, added_by_email text, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select pa.user_id, u.email::text, pa.created_at, a.email::text, pa.user_id = (select auth.uid())
  from public.platform_admin pa
  join auth.users u on u.id = pa.user_id
  left join auth.users a on a.id = pa.added_by
  where pa.revoked_at is null
  order by lower(u.email);
end $$;
revoke execute on function public.platform_admins() from public, anon;
grant execute on function public.platform_admins() to authenticated;

create function public.platform_add_admin(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  insert into public.platform_admin (user_id, added_by)
  values (p_user, (select auth.uid()))
  on conflict (user_id) do update
    set revoked_at = null, revoked_by = null, added_by = excluded.added_by, created_at = now()
    where public.platform_admin.revoked_at is not null;
end $$;
revoke execute on function public.platform_add_admin(uuid) from public, anon;
grant execute on function public.platform_add_admin(uuid) to authenticated;

create function public.platform_remove_admin(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'cannot remove yourself' using errcode = '22023', hint = 'platform_self';
  end if;
  update public.platform_admin set revoked_at = now(), revoked_by = (select auth.uid())
  where user_id = p_user and revoked_at is null;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.platform_remove_admin(uuid) from public, anon;
grant execute on function public.platform_remove_admin(uuid) to authenticated;
