-- Company logo: shown in the menu and when choosing a company. Public bucket
-- (a logo is not sensitive); path <organization_id>/<file>, written by
-- settings.manage only.

alter table public.organization_settings
  add column logo_path text check (logo_path is null or length(logo_path) <= 300);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

create function private.logo_access(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization o
                 where o.id::text = split_part(path, '/', 1)
                   and private.has_org_permission(o.id, 'settings.manage'));
$$;
create policy logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and private.logo_access(name));
create policy logos_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and private.logo_access(name));

-- The logos of the user's organizations (for the menu and the chooser).
create function public.my_organization_logos()
returns table (organization_id uuid, logo_path text)
language sql stable security definer set search_path = '' as $$
  select s.organization_id, s.logo_path from public.organization_settings s
  where s.logo_path is not null and private.is_member(s.organization_id);
$$;
revoke execute on function public.my_organization_logos() from public, anon;
grant execute on function public.my_organization_logos() to authenticated;
