-- AssetNXG v2 · plain reasons when something used by work orders is deleted
-- An asset, room or vendor that jobs point to can't be deleted (the foreign
-- keys refuse it); say why in plain words instead of a database error.

create or replace function private.asset_refs_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;

  if tg_table_name = 'rooms' then
    select count(*) into n from public.assets a where a.room_id = old.id;
    if n > 0 then
      raise exception '% in this room. Move them to another room first.',
        case when n = 1 then 'There is 1 asset' else 'There are ' || n || ' assets' end
        using errcode = '23503';
    end if;
    select count(*) into n from public.spares s where s.room_id = old.id;
    if n > 0 then
      raise exception '% stored in this room. Move them to another room first.',
        case when n = 1 then '1 spare is' else n || ' spares are' end
        using errcode = '23503';
    end if;
    select count(*) into n from public.work_orders w where w.room_id = old.id;
    if n > 0 then
      raise exception 'This room has % on record, so it can''t be deleted. Mark it under maintenance or rename it instead.',
        case when n = 1 then '1 job' else n || ' jobs' end
        using errcode = '23503';
    end if;
  elsif tg_table_name = 'sub_categories' then
    select count(*) into n from public.assets a where a.sub_category_id = old.id;
    if n > 0 then
      raise exception '% this sub-category. Change their sub-category first.',
        case when n = 1 then '1 asset uses' else n || ' assets use' end
        using errcode = '23503';
    end if;
    select count(*) into n from public.spares s where s.sub_category_id = old.id;
    if n > 0 then
      raise exception '% this sub-category. Change their sub-category first.',
        case when n = 1 then '1 spare uses' else n || ' spares use' end
        using errcode = '23503';
    end if;
  elsif tg_table_name = 'vendors' then
    select count(*) into n from public.assets a where a.purchased_from_id = old.id;
    if n > 0 then
      raise exception '% bought from this vendor, so it can''t be deleted.',
        case when n = 1 then '1 asset was' else n || ' assets were' end
        using errcode = '23503';
    end if;
    select count(*) into n from public.contracts c where c.vendor_id = old.id;
    if n > 0 then
      raise exception 'This vendor has % (warranty or AMC), so it can''t be deleted.',
        case when n = 1 then '1 contract' else n || ' contracts' end
        using errcode = '23503';
    end if;
    select count(*) into n from public.spares s where s.vendor_id = old.id;
    if n > 0 then
      raise exception 'This vendor supplies % on record, so it can''t be deleted.',
        case when n = 1 then '1 spare' else n || ' spares' end
        using errcode = '23503';
    end if;
    select count(*) into n from public.work_orders w where w.vendor_id = old.id;
    if n > 0 then
      raise exception 'This vendor did % on record, so it can''t be deleted.',
        case when n = 1 then '1 job' else n || ' jobs' end
        using errcode = '23503';
    end if;
  elsif tg_table_name = 'assets' then
    select count(*) into n from public.work_orders w where w.asset_id = old.id;
    if n > 0 then
      raise exception 'This asset has % on record, so it can''t be deleted. Retire it instead.',
        case when n = 1 then '1 job' else n || ' jobs' end
        using errcode = '23503';
    end if;
  end if;
  return old;
end;
$$;

create trigger assets_before_delete_refs before delete on public.assets
  for each row execute function private.asset_refs_before_delete();
