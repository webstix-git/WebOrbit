-- =============================================================================
-- Profile pictures. profiles.avatar_path is a file in the public bucket `avatars` at <profile id>/<random>.<ext>.
-- Everyone signed in may see the pictures of the people they work with, across companies (Webstix, Midwest, the
-- client), the same way names are copied onto shared rows; public.avatars(ids) returns only id + path, nothing else.
-- People change their own picture (My profile); admins who manage users can change anyone's in their brand.
-- =============================================================================

alter table public.profiles add column avatar_path text
  check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{6,64}\.(png|jpe?g|gif|webp)$');
comment on column public.profiles.avatar_path is 'Profile picture in bucket avatars (public URL). Null = initials.';

-- The picture must be in the person's own folder.
alter table public.profiles add constraint profiles_avatar_own_folder
  check (avatar_path is null or split_part(avatar_path, '/', 1) = id::text);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

/** Can the caller write files in this avatars folder? Their own, or anyone's they may manage. */
create or replace function app.avatar_folder_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_owner uuid; v_brand text;
begin
  begin v_owner := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  if v_owner = auth.uid() then return true; end if;
  select brand_id into v_brand from public.profiles where id = v_owner;
  return v_brand is not null and app.has_perm('admin', 'manage_users', v_brand);
end $$;

create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and app.avatar_folder_ok(name));
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and app.avatar_folder_ok(name))
  with check (bucket_id = 'avatars' and app.avatar_folder_ok(name));
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and app.avatar_folder_ok(name));

/** Picture paths for a list of people (at most 500). Only id and path: no names, emails or anything else. */
create or replace function public.avatars(p_ids uuid[]) returns table (id uuid, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.avatar_path from public.profiles p
   where auth.uid() is not null and p.id = any (p_ids[1:500]) and p.avatar_path is not null;
$$;
revoke all on function public.avatars(uuid[]) from public, anon;
grant execute on function public.avatars(uuid[]) to authenticated;
