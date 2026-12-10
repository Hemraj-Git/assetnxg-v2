-- The installation date can't be in the future either (owner, 10-12-2026:
-- "installation date can't go before the purchase date or after the
-- current date"). The purchase date already can't; "on or after the
-- purchase date" is the table's own check. Same function as in
-- 20261118074101_assets.sql, with one check added. It applies only when the
-- date is set or changed, so an asset saved before this rule still saves.

create or replace function private.asset_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fields jsonb;
  today date := private.org_today(new.organization_id);
begin
  if tg_op = 'INSERT' then
    new.code := private.make_number(new.organization_id, 'asset', 'AST', false);
    new.created_by := auth.uid();
  else
    new.code := old.code;
    new.organization_id := old.organization_id;
    new.qr_key := old.qr_key;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Installation date is locked once the asset exists (03 §2), unless it
    -- was never set.
    if old.installation_date is not null then
      new.installation_date := old.installation_date;
    end if;
  end if;

  new.name := trim(new.name);
  new.manufacturer := nullif(trim(new.manufacturer), '');
  new.model := nullif(trim(new.model), '');
  new.serial_no := nullif(trim(new.serial_no), '');
  new.notes := nullif(trim(new.notes), '');
  new.retire_reason := nullif(trim(new.retire_reason), '');

  if new.purchase_date > today then
    raise exception 'The purchase date can''t be in the future.' using errcode = '22023';
  end if;
  if new.installation_date > today
     and (tg_op = 'INSERT' or new.installation_date is distinct from old.installation_date) then
    raise exception 'The installation date can''t be in the future.' using errcode = '22023';
  end if;
  if new.last_serviced_on > today then
    raise exception 'The last serviced date can''t be in the future.' using errcode = '22023';
  end if;

  -- Retired: when and why; anything else: neither.
  if new.status <> 'retired' then
    new.retired_on := null;
    new.retire_reason := null;
  elsif new.retired_on is null then
    new.retired_on := today;
  end if;

  -- The person it's assigned to is staff of this client.
  if new.assigned_to is not null and not private.is_staff_member(new.organization_id, new.assigned_to) then
    raise exception 'Assign it to a staff member of this organisation.' using errcode = '22023';
  end if;

  -- Specifications follow the sub-category.
  select s.asset_fields into fields
  from public.sub_categories s
  where s.id = new.sub_category_id and s.organization_id = new.organization_id;
  if not found then
    raise exception 'Choose a sub-category of this organisation.' using errcode = '23503';
  end if;
  new.spec_values := private.clean_spec_values(fields, coalesce(new.spec_values, '{}'::jsonb));

  return new;
end;
$$;
