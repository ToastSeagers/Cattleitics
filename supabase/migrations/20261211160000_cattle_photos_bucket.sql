-- Animal photos move out of cattle.image (text) into Storage.
-- The bucket is public-read by exact link only (links hold the farm id and a
-- random id, and nobody can list the bucket). Adding and removing a photo
-- needs membership of the farm whose id is the first folder of the path.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cattle-photos', 'cattle-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Farm members can see their cattle photo files" on storage.objects;
create policy "Farm members can see their cattle photo files" on storage.objects
    for select to authenticated
    using (bucket_id = 'cattle-photos' and public.user_has_farm_access(((storage.foldername(name))[1])::uuid));

drop policy if exists "Farm members can add cattle photos" on storage.objects;
create policy "Farm members can add cattle photos" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'cattle-photos' and public.user_has_farm_access(((storage.foldername(name))[1])::uuid));

drop policy if exists "Farm members can remove cattle photos" on storage.objects;
create policy "Farm members can remove cattle photos" on storage.objects
    for delete to authenticated
    using (bucket_id = 'cattle-photos' and public.user_has_farm_access(((storage.foldername(name))[1])::uuid));

-- A safety copy of every photo as it was before the move. No policies: only
-- the database owner can read it. Drop this table once the owner has
-- confirmed the photos still show.
create table if not exists public.cattle_photo_backup (
    cattle_id uuid primary key,
    farm_id uuid not null,
    tag_id text not null,
    image text not null,
    saved_at timestamptz not null default now()
);
alter table public.cattle_photo_backup enable row level security;

insert into public.cattle_photo_backup (cattle_id, farm_id, tag_id, image)
select id, farm_id, tag_id, image from public.cattle where image like 'data:%'
on conflict (cattle_id) do nothing;
