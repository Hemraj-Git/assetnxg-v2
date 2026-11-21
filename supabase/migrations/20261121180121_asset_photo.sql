-- One main photo per asset (owner, 21-11-2026), set from the asset wizard.
-- Private bucket "asset-photos" at <org>/assets/<file>: Admins upload, the
-- client's staff view (short signed links). The database checks the file
-- is in this client's folder and was really uploaded.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asset-photos', 'asset-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "staff view their client's asset photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'asset-photos'
    and (storage.foldername(name))[1] in (select o::text from private.my_staff_org_ids() o)
  );
create policy "admins upload their client's asset photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'asset-photos'
    and (storage.foldername(name))[1] in (
      select o::text from private.my_org_ids_with_role(array['admin']::public.app_role[]) o
    )
  );

alter table public.assets add column photo_path text check (photo_path is null or length(photo_path) <= 300);

create function private.asset_photo_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.photo_path := nullif(trim(new.photo_path), '');
  if new.photo_path is not null and (tg_op = 'INSERT' or new.photo_path is distinct from old.photo_path) then
    if split_part(new.photo_path, '/', 1) <> new.organization_id::text or split_part(new.photo_path, '/', 2) <> 'assets' then
      raise exception 'Upload the photo again.' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'asset-photos' and o.name = new.photo_path) then
      raise exception 'The photo didn''t finish uploading. Choose it again.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger assets_photo_check before insert or update of photo_path on public.assets
  for each row execute function private.asset_photo_check();

revoke execute on function private.asset_photo_check() from public, anon, authenticated;
grant insert (photo_path), update (photo_path) on public.assets to authenticated;
