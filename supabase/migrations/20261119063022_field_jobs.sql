-- AssetNXG v2 · field app: evidence photos and working a job on the phone
-- (Phase 4). Rules: 02 "Field app" (start photo; checklist per step done /
-- not done with note and photo; problem found; solution; parts used; hand
-- over to vendor with the vendor's details and job sheet photo, and add a
-- new vendor from the phone; completion photo; complete), 03 §6 and §11
-- (assignees update their own jobs; uploads by signed-in people only, into
-- their client's folder; no deletes through the API), v1 fieldTasks
-- draftProblems (closing needs the on-site photo for your own job, the
-- after-repair photo for an in-house breakdown, the after-cleaning photo,
-- and for a vendor job the vendor and their job no.).
--
-- - Field writes go through field_save_job(): only the person assigned,
--   only the fields the phone records; the work_orders trigger still checks
--   every closing rule. Admins keep their own desk path.
-- - A photo is accepted only when it is in this client's folder of the
--   evidence bucket and was uploaded by the person saving it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Files: <organization id>/<table>/<record id>/<file>. Any member of the
-- client uploads into its folder (guests too, for request photos); staff
-- read; a person always reads what they uploaded. No update or delete.
create policy "members upload evidence to their client" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] in (select o::text from private.my_org_ids() o)
  );
create policy "staff read evidence; people their own" on storage.objects for select to authenticated
  using (
    bucket_id = 'evidence'
    and (
      (storage.foldername(name))[1] in (select o::text from private.my_staff_org_ids() o)
      or owner_id = (select auth.uid())::text
    )
  );

alter table public.work_orders add column vendor_job_sheet text;

-- A photo this person may put on a record: in the client's folder of the
-- evidence bucket and uploaded by them.
create function private.evidence_ok(p_org uuid, p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_path is null or (
    split_part(p_path, '/', 1) = p_org::text
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'evidence' and o.name = p_path and o.owner_id = (select auth.uid())::text
    )
  );
$$;

-- Save the job from the phone: the person assigned only. p_patch holds the
-- fields the phone records; p_complete closes it (otherwise a scheduled job
-- moves to In progress). Returns the job's number.
create function public.field_save_job(p_org uuid, p_job uuid, p_patch jsonb, p_complete boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.work_orders;
  k text;
  allowed text[];
  item jsonb;
  resp jsonb;
  val jsonb;
  responses jsonb;
  parts jsonb := null;
  photo text;
  admin_id uuid;
  vendor_name text;
  next_done_by public.done_by;
  v_start text;
  v_completion text;
  v_sheet text;
  v_vendor uuid;
  v_ticket text;
begin
  select * into w from public.work_orders x where x.id = p_job and x.organization_id = p_org for update;
  if not found then
    raise exception 'This job was removed or reassigned. Go back to your list.' using errcode = '22023';
  end if;
  if w.assigned_to is distinct from auth.uid() then
    raise exception 'This job isn''t assigned to you any more.' using errcode = '42501';
  end if;
  if w.status not in ('scheduled', 'in_progress') then
    raise exception 'This job is already %; it can''t be changed.', replace(w.status::text, '_', ' ') using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_patch, '{}'::jsonb)) <> 'object' then
    raise exception 'Nothing to save.' using errcode = '22023';
  end if;

  allowed := case when w.kind = 'housekeeping'
    then array['checklist_responses', 'technician_remarks', 'start_photo', 'completion_photo']
    else array['checklist_responses', 'diagnosis', 'solution', 'technician_remarks', 'parts_used', 'done_by', 'vendor_id',
               'vendor_ticket_no', 'vendor_tech_name', 'vendor_tech_phone', 'vendor_service_on', 'vendor_remarks', 'vendor_cost',
               'start_photo', 'completion_photo', 'vendor_job_sheet']
  end;
  for k in select jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) loop
    if not k = any (allowed) then
      raise exception 'The phone can''t change %.', k using errcode = '22023';
    end if;
  end loop;

  -- Checklist answers: only this job's steps, in each step's kind of answer;
  -- a photo must be the person's own upload.
  responses := w.checklist_responses;
  if p_patch ? 'checklist_responses' then
    if jsonb_typeof(p_patch -> 'checklist_responses') <> 'object' then
      raise exception 'The checklist answers were not readable. Try again.' using errcode = '22023';
    end if;
    responses := '{}'::jsonb;
    for item in select e from jsonb_array_elements(w.checklist) e loop
      resp := p_patch -> 'checklist_responses' -> (item ->> 'key');
      if resp is null or jsonb_typeof(resp) <> 'object' then
        continue;
      end if;
      val := resp -> 'value';
      if val is not null and jsonb_typeof(val) <> 'null' then
        if (item ->> 'response') = 'checkbox' and jsonb_typeof(val) <> 'boolean' then
          raise exception 'Tick or untick “%”.', item ->> 'text' using errcode = '22023';
        elsif (item ->> 'response') = 'pass_fail' and not (val #>> '{}') = any (array['pass', 'fail']) then
          raise exception 'Choose Pass or Fail for “%”.', item ->> 'text' using errcode = '22023';
        elsif (item ->> 'response') = 'yes_no' and not (val #>> '{}') = any (array['yes', 'no']) then
          raise exception 'Choose Yes or No for “%”.', item ->> 'text' using errcode = '22023';
        elsif (item ->> 'response') = 'numeric' and not (val #>> '{}') ~ '^-?\d{1,9}(\.\d{1,3})?$' then
          raise exception 'Enter a number for “%”.', item ->> 'text' using errcode = '22023';
        elsif (item ->> 'response') = 'text' and length(val #>> '{}') > 500 then
          raise exception 'Keep the answer to “%” under 500 characters.', item ->> 'text' using errcode = '22023';
        end if;
      end if;
      if length(coalesce(resp ->> 'remarks', '')) > 500 then
        raise exception 'Keep the note on “%” under 500 characters.', item ->> 'text' using errcode = '22023';
      end if;
      photo := nullif(resp ->> 'photo', '');
      if photo is distinct from nullif(w.checklist_responses -> (item ->> 'key') ->> 'photo', '') and not private.evidence_ok(p_org, photo) then
        raise exception 'The photo for “%” didn''t finish uploading. Take it again.', item ->> 'text' using errcode = '22023';
      end if;
      responses := responses || jsonb_build_object(item ->> 'key', jsonb_strip_nulls(jsonb_build_object(
        'value', case when val is null or jsonb_typeof(val) = 'null' then null else val end,
        'remarks', nullif(trim(resp ->> 'remarks'), ''),
        'photo', photo
      )));
    end loop;
  end if;

  -- Parts used: name and quantity.
  if p_patch ? 'parts_used' then
    if jsonb_typeof(p_patch -> 'parts_used') <> 'array' or jsonb_array_length(p_patch -> 'parts_used') > 50 then
      raise exception 'Up to 50 parts can be listed.' using errcode = '22023';
    end if;
    parts := '[]'::jsonb;
    for item in select e from jsonb_array_elements(p_patch -> 'parts_used') e loop
      if length(trim(coalesce(item ->> 'name', ''))) not between 1 and 120
         or coalesce(item ->> 'qty', '') !~ '^\d{1,3}$' or (item ->> 'qty')::int < 1 then
        raise exception 'Give each part a name and a quantity from 1 to 999.' using errcode = '22023';
      end if;
      parts := parts || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'name', trim(item ->> 'name'), 'qty', (item ->> 'qty')::int, 'notes', nullif(left(trim(item ->> 'notes'), 120), ''))));
    end loop;
  end if;

  -- Photos on the job itself.
  v_start := case when p_patch ? 'start_photo' then nullif(p_patch ->> 'start_photo', '') else w.start_photo end;
  v_completion := case when p_patch ? 'completion_photo' then nullif(p_patch ->> 'completion_photo', '') else w.completion_photo end;
  v_sheet := case when p_patch ? 'vendor_job_sheet' then nullif(p_patch ->> 'vendor_job_sheet', '') else w.vendor_job_sheet end;
  if (v_start is distinct from w.start_photo and not private.evidence_ok(p_org, v_start))
     or (v_completion is distinct from w.completion_photo and not private.evidence_ok(p_org, v_completion))
     or (v_sheet is distinct from w.vendor_job_sheet and not private.evidence_ok(p_org, v_sheet)) then
    raise exception 'A photo didn''t finish uploading. Take it again.' using errcode = '22023';
  end if;

  next_done_by := case when p_patch ? 'done_by' then (p_patch ->> 'done_by')::public.done_by else w.done_by end;
  if next_done_by = 'vendor' and w.kind <> 'corrective' then
    raise exception 'Only breakdowns are handed to a vendor.' using errcode = '22023';
  end if;
  v_vendor := case when p_patch ? 'vendor_id' then nullif(p_patch ->> 'vendor_id', '')::uuid else w.vendor_id end;
  v_ticket := case when p_patch ? 'vendor_ticket_no' then nullif(left(trim(p_patch ->> 'vendor_ticket_no'), 60), '') else w.vendor_ticket_no end;
  if next_done_by = 'vendor' and v_vendor is null then
    raise exception 'Choose the vendor.' using errcode = '22023';
  end if;

  -- The field's closing rules (v1), on top of the job's own.
  if p_complete then
    if w.kind = 'housekeeping' then
      if v_completion is null then
        raise exception 'Take the after-cleaning photo.' using errcode = '22023';
      end if;
    else
      if next_done_by = 'in_house' and v_start is null then
        raise exception 'Take the photo with the asset on site.' using errcode = '22023';
      end if;
      if w.kind = 'corrective' and next_done_by = 'in_house' and v_completion is null then
        raise exception 'Take the after-repair photo.' using errcode = '22023';
      end if;
      if next_done_by = 'vendor' and v_ticket is null then
        raise exception 'Enter the vendor''s ticket or job number.' using errcode = '22023';
      end if;
    end if;
  end if;

  update public.work_orders x
  set checklist_responses = responses,
      diagnosis = case when p_patch ? 'diagnosis' then left(p_patch ->> 'diagnosis', 2000) else x.diagnosis end,
      solution = case when p_patch ? 'solution' then left(p_patch ->> 'solution', 2000) else x.solution end,
      technician_remarks = case when p_patch ? 'technician_remarks' then left(p_patch ->> 'technician_remarks', 2000) else x.technician_remarks end,
      parts_used = coalesce(parts, x.parts_used),
      done_by = next_done_by,
      vendor_id = v_vendor,
      vendor_ticket_no = v_ticket,
      vendor_tech_name = case when p_patch ? 'vendor_tech_name' then nullif(left(trim(p_patch ->> 'vendor_tech_name'), 120), '') else x.vendor_tech_name end,
      vendor_tech_phone = case when p_patch ? 'vendor_tech_phone' then nullif(left(trim(p_patch ->> 'vendor_tech_phone'), 30), '') else x.vendor_tech_phone end,
      vendor_service_on = case when p_patch ? 'vendor_service_on' then nullif(p_patch ->> 'vendor_service_on', '')::date else x.vendor_service_on end,
      vendor_remarks = case when p_patch ? 'vendor_remarks' then nullif(left(trim(p_patch ->> 'vendor_remarks'), 1000), '') else x.vendor_remarks end,
      vendor_cost = case when p_patch ? 'vendor_cost' then nullif(p_patch ->> 'vendor_cost', '')::numeric else x.vendor_cost end,
      start_photo = v_start,
      completion_photo = v_completion,
      vendor_job_sheet = case when next_done_by = 'vendor' then v_sheet end,
      status = case when p_complete then 'completed'::public.work_status else 'in_progress'::public.work_status end
  where x.id = w.id;

  -- Handed to a vendor: the client's Admins are told (02 "Background behaviour").
  if next_done_by = 'vendor' and w.done_by <> 'vendor' then
    select v.name into vendor_name from public.vendors v where v.id = v_vendor;
    for admin_id in select * from private.org_admin_ids(p_org) loop
      perform private.notify(
        p_org, admin_id, 'vendor_handover',
        'Handed to vendor: ' || w.title,
        concat_ws(' · ', coalesce(vendor_name, 'a vendor'), case when v_ticket is not null then 'job no. ' || v_ticket end),
        'work_orders', w.id, w.code
      );
    end loop;
  end if;
  return w.code;
end;
$$;

-- A repair vendor added from the phone (v1 0052): name and phone; the office
-- adds the rest later. Technicians only. Returns the new vendor's id.
create function public.field_add_vendor(p_org uuid, p_name text, p_phone text, p_contact text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not private.has_role(p_org, 'technician') then
    raise exception 'Only technicians add vendors from the phone.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Enter the vendor''s name.' using errcode = '22023';
  end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 6 and 15 then
    raise exception 'Enter a phone number.' using errcode = '22023';
  end if;
  if exists (select 1 from public.vendors v where v.organization_id = p_org and lower(v.name) = lower(trim(p_name))) then
    raise exception '% is already in the list. Choose it there.', trim(p_name) using errcode = '23505';
  end if;
  insert into public.vendors (organization_id, name, phone, contact_person)
  values (p_org, trim(p_name), trim(p_phone), nullif(trim(p_contact), ''))
  returning id into new_id;
  return new_id;
end;
$$;

-- Outside repairs from the phone: the dispatch and return photos.
create function private.outside_repair_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' and new.dispatch_photo is not null and not private.evidence_ok(new.organization_id, new.dispatch_photo))
     or (tg_op = 'UPDATE' and new.return_photo is distinct from old.return_photo and not private.evidence_ok(new.organization_id, new.return_photo)) then
    raise exception 'The photo didn''t finish uploading. Take it again.' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    new.dispatch_photo := old.dispatch_photo;
  end if;
  return new;
end;
$$;

create trigger outside_repairs_photos before insert or update on public.outside_repairs
  for each row execute function private.outside_repair_photos();

grant insert (dispatch_photo) on public.outside_repairs to authenticated;
grant update (return_photo) on public.outside_repairs to authenticated;

revoke execute on function private.evidence_ok(uuid, text), private.outside_repair_photos() from public, anon, authenticated;
revoke execute on function public.field_save_job(uuid, uuid, jsonb, boolean), public.field_add_vendor(uuid, text, text, text) from public, anon;
grant execute on function public.field_save_job(uuid, uuid, jsonb, boolean), public.field_add_vendor(uuid, text, text, text) to authenticated;
