-- AssetNXG v2 · field app: conducting an inspection on the phone (Phase 4).
-- Rules: 02 "Field app" (start photo → checkpoints Pass/Fail with "What is
-- wrong" and a photo where required → remarks → end photo → submit), 03 §8,
-- v1 fieldInspections (a photo at the asset before starting and one at the
-- end, as proof the inspector was there). The inspections trigger still
-- checks every completion rule and works out the result.

create function public.field_save_inspection(p_org uuid, p_inspection uuid, p_patch jsonb, p_complete boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.inspections;
  k text;
  item jsonb;
  resp jsonb;
  v text;
  photo text;
  answers jsonb;
  v_start text;
  v_end text;
begin
  select * into i from public.inspections x where x.id = p_inspection and x.organization_id = p_org for update;
  if not found then
    raise exception 'This inspection was removed or reassigned. Go back to your list.' using errcode = '22023';
  end if;
  if i.assigned_to is distinct from auth.uid() then
    raise exception 'This inspection isn''t assigned to you any more.' using errcode = '42501';
  end if;
  if i.status not in ('scheduled', 'in_progress') then
    raise exception 'This inspection is already %; it can''t be changed.', replace(i.status::text, '_', ' ') using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_patch, '{}'::jsonb)) <> 'object' then
    raise exception 'Nothing to save.' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) loop
    if not k = any (array['responses', 'remarks', 'start_photo', 'end_photo']) then
      raise exception 'The phone can''t change %.', k using errcode = '22023';
    end if;
  end loop;

  answers := i.responses;
  if p_patch ? 'responses' then
    if jsonb_typeof(p_patch -> 'responses') <> 'object' then
      raise exception 'The answers were not readable. Try again.' using errcode = '22023';
    end if;
    answers := '{}'::jsonb;
    for item in select e from jsonb_array_elements(i.checklist) e loop
      resp := p_patch -> 'responses' -> (item ->> 'key');
      if resp is null or jsonb_typeof(resp) <> 'object' then
        continue;
      end if;
      v := nullif(resp ->> 'value', '');
      if v is not null and not v = any (array['pass', 'fail', 'na']) then
        raise exception 'Choose Pass, Fail or N/A for “%”.', item ->> 'text' using errcode = '22023';
      end if;
      if length(coalesce(resp ->> 'remarks', '')) > 500 then
        raise exception 'Keep the note on “%” under 500 characters.', item ->> 'text' using errcode = '22023';
      end if;
      photo := nullif(resp ->> 'photo', '');
      if photo is distinct from nullif(i.responses -> (item ->> 'key') ->> 'photo', '') and not private.evidence_ok(p_org, photo) then
        raise exception 'The photo for “%” didn''t finish uploading. Take it again.', item ->> 'text' using errcode = '22023';
      end if;
      answers := answers || jsonb_build_object(item ->> 'key', jsonb_strip_nulls(jsonb_build_object(
        'value', v, 'remarks', nullif(trim(resp ->> 'remarks'), ''), 'photo', photo)));
    end loop;
  end if;

  v_start := case when p_patch ? 'start_photo' then nullif(p_patch ->> 'start_photo', '') else i.start_photo end;
  v_end := case when p_patch ? 'end_photo' then nullif(p_patch ->> 'end_photo', '') else i.end_photo end;
  if (v_start is distinct from i.start_photo and not private.evidence_ok(p_org, v_start))
     or (v_end is distinct from i.end_photo and not private.evidence_ok(p_org, v_end)) then
    raise exception 'A photo didn''t finish uploading. Take it again.' using errcode = '22023';
  end if;
  if p_complete and v_start is null then
    raise exception 'Take the photo at the asset before starting.' using errcode = '22023';
  end if;
  if p_complete and v_end is null then
    raise exception 'Take the photo at the end of the inspection.' using errcode = '22023';
  end if;

  update public.inspections x
  set responses = answers,
      remarks = case when p_patch ? 'remarks' then nullif(left(trim(p_patch ->> 'remarks'), 2000), '') else x.remarks end,
      start_photo = v_start,
      end_photo = v_end,
      status = case when p_complete then 'completed'::public.inspection_status else 'in_progress'::public.inspection_status end
  where x.id = i.id;
  return i.code;
end;
$$;

revoke execute on function public.field_save_inspection(uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.field_save_inspection(uuid, uuid, jsonb, boolean) to authenticated;
