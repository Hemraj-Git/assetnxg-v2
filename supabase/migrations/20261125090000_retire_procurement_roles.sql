-- Roles (owner, 25-11-2026): Quality Manager, Building Security Supervisor and
-- Store In-charge are not used in procurement any more, and "Director /
-- Principal" is now just "Director".
--
-- The store (store requests, stock counts) is run by the Procurement
-- Executive, with the Procurement Manager as the fallback.
--
-- Postgres can't drop a value from an enum without rebuilding every column,
-- function and policy that uses app_role, so the three values stay in the
-- type, retired: nobody can be given them (check constraints below), and no
-- function or policy names them.

-- ── Nobody holds them (none did on 25-11-2026) ────────────────────────────
update public.memberships
   set roles = array_remove(array_remove(array_remove(roles,
         'quality_manager'::public.app_role), 'store_incharge'::public.app_role), 'security_supervisor'::public.app_role)
 where roles && array['quality_manager', 'store_incharge', 'security_supervisor']::public.app_role[];

alter table public.memberships
  add constraint memberships_no_retired_roles
  check (not (roles && array['quality_manager', 'store_incharge', 'security_supervisor']::public.app_role[]));

update public.approval_steps
   set roles = array_remove(array_remove(array_remove(roles,
         'quality_manager'::public.app_role), 'store_incharge'::public.app_role), 'security_supervisor'::public.app_role)
 where roles && array['quality_manager', 'store_incharge', 'security_supervisor']::public.app_role[];

alter table public.approval_steps
  add constraint approval_steps_no_retired_roles
  check (not (roles && array['quality_manager', 'store_incharge', 'security_supervisor']::public.app_role[]));

-- ── Labels ─────────────────────────────────────────────────────────────────
create or replace function private.role_label(p_role public.app_role)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'admin' then 'Admin'
    when 'faculty' then 'Faculty'
    when 'technician' then 'Technician'
    when 'housekeeping' then 'Housekeeping'
    when 'guest' then 'Guest'
    when 'procurement_manager' then 'Procurement Manager'
    when 'procurement_executive' then 'Procurement Executive'
    when 'hod' then 'Head of department'
    when 'accounts' then 'Accounts'
    when 'director' then 'Director'
    when 'dean' then 'Dean'
  end;
$$;

-- Past the top of the department tree, the Director approves.
create or replace function private.resolve_department_approver(p_org uuid, p_department uuid, p_requester uuid)
returns table(approver_user_id uuid, approver_role public.app_role, department_id uuid, on_behalf_of uuid, note text)
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  cur uuid := p_department;
  dep record;
  standin uuid;
  standin_until date;
  why text;
  depth int := 0;
begin
  if p_department is null then
    why := 'the requester has no department';
  end if;

  while cur is not null and depth < 50 loop
    select d.id, d.name::text as name, d.parent_id, d.head_user_id
      into dep
    from public.departments d
    where d.id = cur and d.organization_id = p_org;
    exit when not found;

    if dep.head_user_id is not null and private.is_staff_member(p_org, dep.head_user_id)
       and dep.head_user_id <> p_requester then
      select d.to_user_id, d.ends_on into standin, standin_until
      from public.approval_delegations d
      where d.organization_id = p_org
        and d.from_user_id = dep.head_user_id
        and private.org_today(p_org) between d.starts_on and d.ends_on
        and private.is_staff_member(p_org, d.to_user_id)
      order by d.created_at desc
      limit 1;

      if standin is not null and standin <> p_requester then
        return query select
          standin, null::public.app_role, dep.id, dep.head_user_id,
          format('%s, standing in for %s (head of %s) until %s',
                 private.person_name(standin), private.person_name(dep.head_user_id),
                 dep.name, to_char(standin_until, 'DD-MM-YYYY'))
          || coalesce(', because ' || why, '');
        return;
      end if;

      return query select
        dep.head_user_id, null::public.app_role, dep.id, null::uuid,
        format('%s, head of %s', private.person_name(dep.head_user_id), dep.name)
        || coalesce(', because ' || why, '');
      return;
    elsif dep.head_user_id = p_requester then
      why := coalesce(why, format('the requester heads %s', dep.name));
    else
      why := coalesce(why, format('%s has no head', dep.name));
    end if;

    standin := null;
    cur := dep.parent_id;
    depth := depth + 1;
  end loop;

  return query select
    null::uuid, 'director'::public.app_role, null::uuid, null::uuid,
    'The Director' || coalesce(', because ' || why, '')
      || case when p_department is not null then ' and no department above has a head who can approve' else '' end;
end;
$$;

-- ── Who reaches the procurement desk and sees every requisition ───────────
create or replace function private.my_procurement_desk_org_ids()
returns setof uuid
language sql
stable security definer
set search_path = ''
as $$
  select o from private.my_org_ids_with_role(array[
    'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean']::public.app_role[]) o
  where private.org_has_module(o, 'procurement');
$$;

create or replace function private.can_see_requisition(p_org uuid, p_dept uuid, p_requester uuid, p_id uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select p_org in (select private.my_staff_org_ids())
    and private.org_has_module(p_org, 'procurement')
    and (
      p_requester = (select auth.uid())
      or p_org in (select private.my_org_ids_with_role(array[
           'admin', 'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean']::public.app_role[]))
      or private.heads_department_or_above(p_org, p_dept, (select auth.uid()))
      or exists (
        select 1 from public.approvals a
        where a.entity_table = 'requisitions' and a.entity_id = p_id
          and (a.decided_by = (select auth.uid()) or (a.status = 'pending' and private.approval_can_decide(a, (select auth.uid())))))
    );
$$;

-- ── The store: the Procurement Executive, or the Manager as fallback ──────
create or replace function private.handles_store(p_org uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids_with_role(array[
           'procurement_executive', 'procurement_manager']::public.app_role[]))
    and private.org_has_module(p_org, 'procurement')
    and private.org_has_module(p_org, 'spares');
$$;

-- Who is told about store requests and counts: the Executives; with none,
-- the Managers.
create or replace function private.store_people(p_org uuid)
returns setof uuid
language sql
stable security definer
set search_path = ''
as $$
  with execs as (
    select m.user_id from public.memberships m
    where m.organization_id = p_org and 'procurement_executive' = any (m.roles) and private.is_staff_member(p_org, m.user_id)
  )
  select user_id from execs
  union all
  select m.user_id from public.memberships m
  where not exists (select 1 from execs)
    and m.organization_id = p_org and 'procurement_manager' = any (m.roles) and private.is_staff_member(p_org, m.user_id);
$$;

create or replace function private.can_see_material_request(p_org uuid, p_dept uuid, p_requester uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select p_org in (select private.my_staff_org_ids())
    and private.org_has_module(p_org, 'procurement')
    and private.org_has_module(p_org, 'spares')
    and (
      p_requester = (select auth.uid())
      or p_org in (select private.my_org_ids_with_role(array[
           'admin', 'procurement_executive', 'procurement_manager']::public.app_role[]))
      or private.heads_department_or_above(p_org, p_dept, (select auth.uid()))
    );
$$;

drop policy "store and admins read stock counts" on public.stock_counts;
create policy "store and admins read stock counts" on public.stock_counts for select to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array[
           'admin', 'procurement_executive', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement'))
         and (select private.org_has_module(organization_id, 'spares')));

drop policy "store and admins read stock count lines" on public.stock_count_lines;
create policy "store and admins read stock count lines" on public.stock_count_lines for select to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array[
           'admin', 'procurement_executive', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement'))
         and (select private.org_has_module(organization_id, 'spares')));

comment on type public.app_role is
  'quality_manager, store_incharge and security_supervisor are retired (owner, 25-11-2026): blocked by check constraints, used nowhere.';
