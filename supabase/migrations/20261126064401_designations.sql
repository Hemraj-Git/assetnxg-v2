-- Designations (owner, 26-11-2026): a person's job title in a client
-- ("Assistant Professor", "Lab Technician"). Each client keeps its own list,
-- so everyone is spelled the same way; Admins add to it from the People
-- page or the Designations tab. Optional, one per membership (a person in
-- two clients can hold a different title in each). Not a role: it gives no
-- access.

create table public.designations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name extensions.citext not null
    check (length(trim(name::text)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

comment on table public.designations is
  'A client''s list of job titles (owner, 26-11-2026). Optional on a membership; gives no access.';

create or replace function private.designation_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.organization_id := old.organization_id;
  end if;
  new.name := regexp_replace(trim(new.name::text), '\s+', ' ', 'g');
  return new;
end;
$$;

create trigger designations_before_write before insert or update on public.designations
  for each row execute function private.designation_before_write();
create trigger designations_updated_at before update on public.designations
  for each row execute function private.set_updated_at();
create trigger designations_audit after insert or update or delete on public.designations
  for each row execute function private.audit_row();

-- One per membership, from the same client's list. Deleting a designation
-- leaves the people who had it with none.
alter table public.memberships add column designation_id uuid;
alter table public.memberships
  add constraint memberships_designation_fkey
  foreign key (organization_id, designation_id)
  references public.designations (organization_id, id)
  on delete set null (designation_id);
create index memberships_designation_idx on public.memberships (organization_id, designation_id)
  where designation_id is not null;

-- ── RLS and grants ─────────────────────────────────────────────────────────
alter table public.designations enable row level security;

create policy "staff read designations" on public.designations for select to authenticated
  using (organization_id in (select private.my_staff_org_ids()));
create policy "admins add designations" on public.designations for insert to authenticated
  with check (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])));
create policy "admins change designations" on public.designations for update to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])))
  with check (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])));
create policy "admins delete designations" on public.designations for delete to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin']::public.app_role[])));

revoke all on public.designations from anon;
revoke insert, update, truncate, trigger, references on public.designations from authenticated;
grant select, delete on public.designations to authenticated;
grant insert (organization_id, name) on public.designations to authenticated;
grant update (name) on public.designations to authenticated;

grant insert (designation_id) on public.memberships to authenticated;
grant update (designation_id) on public.memberships to authenticated;
