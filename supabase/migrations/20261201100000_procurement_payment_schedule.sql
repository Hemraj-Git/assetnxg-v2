-- Procurement payments (owner, 01-12-2026), part 1: the payment schedule.
--
-- The Procurement Manager says how a purchase order is paid before it goes
-- to Accounts: 1 to 10 parts (advance, on dispatch, on delivery, after
-- everything is received, on a date), in percent, adding up to exactly 100.
-- The database works out the amounts; the last part takes the rounding
-- difference. Accounts approves the schedule with the PO; then it is fixed.
--
-- Changes to what is live:
--   * new tables po_payment_parts and payment_plan_templates (three plans
--     are added for each client that uses procurement);
--   * submit_purchase_order is replaced: it refuses a PO without a schedule;
--   * a new trigger on purchase_orders gives a new PO the default plan.
-- No existing row is changed. Existing POs get no schedule.

-- Who sees schedules and payments: the procurement desk roles and Admins.
create function private.my_payment_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o from private.my_org_ids_with_role(array[
    'admin', 'procurement_manager', 'procurement_executive', 'accounts', 'director', 'dean']::public.app_role[]) o
  where private.org_has_module(o, 'procurement');
$$;
revoke execute on function private.my_payment_org_ids() from public, anon;
grant execute on function private.my_payment_org_ids() to authenticated;

-- ── Tables ─────────────────────────────────────────────────────────────────
create table public.po_payment_parts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  po_id uuid not null references public.purchase_orders (id) on delete cascade,
  position smallint not null check (position between 1 and 10),
  label text not null check (length(trim(label)) between 1 and 80),
  percent numeric(5, 2) not null check (percent > 0 and percent <= 100),
  amount numeric(14, 2) not null check (amount >= 0),
  due text not null check (due in ('advance', 'on_dispatch', 'on_delivery', 'after_receipt', 'on_date')),
  days_after smallint not null default 0 check (days_after between 0 and 365),
  due_date date,
  reminded_on date,
  created_at timestamptz not null default now(),
  unique (po_id, position),
  check ((due = 'on_date') = (due_date is not null))
);
create index po_payment_parts_org on public.po_payment_parts (organization_id);

create table public.payment_plan_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  parts jsonb not null,
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payment_plan_templates_org on public.payment_plan_templates (organization_id);
create unique index payment_plan_templates_one_default on public.payment_plan_templates (organization_id) where is_default and active;

comment on table public.po_payment_parts is 'How a PO is paid: its parts, in order, adding up to 100% and the PO total. Owner, 01-12-2026.';
comment on table public.payment_plan_templates is 'The client''s payment plans to start a PO''s schedule from. Owner, 01-12-2026.';

-- What is wrong with a list of parts, or null. p_dates: a plan template
-- can't name a date; p_service: a service isn't dispatched or delivered.
create function private.payment_parts_problem(p_parts jsonb, p_service boolean, p_dates boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  it jsonb;
  n integer := 0;
  v_sum numeric := 0;
  v_due text;
begin
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 1 and 10 then
    return 'A payment schedule has 1 to 10 parts.';
  end if;
  for it in select e from jsonb_array_elements(p_parts) e loop
    n := n + 1;
    if jsonb_typeof(it) <> 'object' or length(trim(coalesce(it ->> 'label', ''))) not between 1 and 80 then
      return 'Part ' || n || ': give it a name, up to 80 characters.';
    end if;
    if coalesce(it ->> 'percent', '') !~ '^\d{1,3}(\.\d{1,2})?$' or (it ->> 'percent')::numeric <= 0 or (it ->> 'percent')::numeric > 100 then
      return 'Part ' || n || ': the percentage is a number above 0, up to 100.';
    end if;
    v_sum := v_sum + (it ->> 'percent')::numeric;
    v_due := coalesce(it ->> 'due', '');
    if v_due not in ('advance', 'on_dispatch', 'on_delivery', 'after_receipt', 'on_date') then
      return 'Part ' || n || ': say when it is due.';
    end if;
    if p_service and v_due in ('on_dispatch', 'on_delivery') then
      return 'Part ' || n || ': a service isn''t dispatched or delivered. Choose in advance, after the work is accepted, or a date.';
    end if;
    if v_due = 'on_date' then
      if not p_dates then
        return 'Part ' || n || ': a plan can''t name a date. Choose the date on the purchase order.';
      end if;
      if coalesce(it ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
        return 'Part ' || n || ': enter the date it is due.';
      end if;
    end if;
    if coalesce(nullif(it ->> 'days', ''), '0') !~ '^\d{1,3}$' or coalesce(nullif(it ->> 'days', ''), '0')::integer > 365 then
      return 'Part ' || n || ': days after is a whole number, up to 365.';
    end if;
  end loop;
  if v_sum <> 100 then
    return 'The parts add up to ' || trim(to_char(v_sum, 'FM999990.##'), '.') || '%. They must add up to 100%.';
  end if;
  return null;
end;
$$;

create function private.payment_plan_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_problem text;
begin
  new.name := trim(new.name);
  new.updated_at := now();
  v_problem := private.payment_parts_problem(new.parts, false, false);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger payment_plan_templates_check before insert or update on public.payment_plan_templates
  for each row execute function private.payment_plan_check();

create trigger po_payment_parts_audit after insert or update or delete on public.po_payment_parts
  for each row execute function private.audit_row();
create trigger payment_plan_templates_audit after insert or update or delete on public.payment_plan_templates
  for each row execute function private.audit_row();

-- Replaces a PO's parts. Amounts: each rounded; the last takes the rest.
create function private.write_payment_parts(p_org uuid, p_po uuid, p_total numeric, p_parts jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  it record;
  v_count integer := jsonb_array_length(p_parts);
  v_left numeric(14, 2) := p_total;
  v_amount numeric(14, 2);
begin
  delete from public.po_payment_parts where po_id = p_po;
  for it in select e.value as v, e.ordinality as n from jsonb_array_elements(p_parts) with ordinality e order by e.ordinality loop
    v_amount := case when it.n = v_count then v_left else round(p_total * (it.v ->> 'percent')::numeric / 100, 2) end;
    if v_amount < 0 then
      raise exception 'The last part is too small for this total. Use fewer or larger parts.' using errcode = '22023';
    end if;
    v_left := v_left - v_amount;
    insert into public.po_payment_parts (organization_id, po_id, position, label, percent, amount, due, days_after, due_date)
    values (p_org, p_po, it.n, trim(it.v ->> 'label'), (it.v ->> 'percent')::numeric, v_amount, it.v ->> 'due',
            case when it.v ->> 'due' = 'on_date' then 0 else coalesce(nullif(it.v ->> 'days', ''), '0')::integer end,
            case when it.v ->> 'due' = 'on_date' then (it.v ->> 'date')::date end);
  end loop;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'That date doesn''t exist. Enter it again.' using errcode = '22023';
end;
$$;

create function private.seed_payment_plans(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.payment_plan_templates t where t.organization_id = p_org) then return; end if;
  insert into public.payment_plan_templates (organization_id, name, parts, is_default) values
    (p_org, '100% after receipt (30 days)',
     '[{"label":"Full payment","percent":100,"due":"after_receipt","days":30}]', true),
    (p_org, '50% advance, 50% after receipt',
     '[{"label":"Advance","percent":50,"due":"advance","days":0},{"label":"Balance","percent":50,"due":"after_receipt","days":15}]', false),
    (p_org, '30 / 40 / 30',
     '[{"label":"Advance","percent":30,"due":"advance","days":0},{"label":"On delivery","percent":40,"due":"on_delivery","days":0},{"label":"After everything is received","percent":30,"due":"after_receipt","days":0}]', false);
end;
$$;
select private.seed_payment_plans(s.organization_id) from public.procurement_settings s;

-- A new PO starts from the client's default plan.
create function private.po_start_payment_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parts jsonb;
  v_kind text;
begin
  perform private.seed_payment_plans(new.organization_id);
  select t.parts into v_parts from public.payment_plan_templates t
  where t.organization_id = new.organization_id and t.is_default and t.active limit 1;
  if v_parts is null then return null; end if;
  select r.kind into v_kind from public.requisitions r where r.id = new.requisition_id;
  if v_kind = 'service' then
    select jsonb_agg(case when e.value ->> 'due' in ('on_dispatch', 'on_delivery')
                          then jsonb_set(e.value, '{due}', '"after_receipt"') else e.value end order by e.ordinality)
      into v_parts
    from jsonb_array_elements(v_parts) with ordinality e;
  end if;
  perform private.write_payment_parts(new.organization_id, new.id, new.total, v_parts);
  return null;
end;
$$;
create trigger purchase_orders_start_payment_plan after insert on public.purchase_orders
  for each row execute function private.po_start_payment_plan();

-- The Procurement Manager sets the schedule on a draft. A PO that was
-- already past the draft when this was built may be given one once.
create function public.set_po_payment_parts(p_org uuid, p_po uuid, p_parts jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  v_kind text;
  v_problem text;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager sets how a purchase order is paid.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status in ('closed', 'cancelled') then
    raise exception 'That purchase order can''t be changed now.' using errcode = '22023';
  end if;
  if p.status <> 'draft' and exists (select 1 from public.po_payment_parts x where x.po_id = p_po) then
    raise exception 'Accounts approves the payment schedule with the purchase order, so it can''t change now.' using errcode = '22023';
  end if;
  select r.kind into v_kind from public.requisitions r where r.id = p.requisition_id;
  v_problem := private.payment_parts_problem(p_parts, v_kind = 'service', true);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform private.write_payment_parts(p_org, p_po, p.total, p_parts);
end;
$$;

-- Replaced: a PO goes to Accounts only with a complete schedule.
create or replace function public.submit_purchase_order(p_org uuid, p_po uuid)
returns public.po_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  if not (private.has_role(p_org, 'procurement_manager') and private.org_has_module(p_org, 'procurement')) then
    raise exception 'Only the Procurement Manager sends a purchase order to Accounts.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found or p.status <> 'draft' then
    raise exception 'Only a draft purchase order goes to Accounts.' using errcode = '22023';
  end if;
  if coalesce((select sum(x.percent) from public.po_payment_parts x where x.po_id = p_po), 0) <> 100
     or coalesce((select sum(x.amount) from public.po_payment_parts x where x.po_id = p_po), 0) <> p.total then
    raise exception 'Set the payment schedule first: Accounts approves how it is paid with the purchase order.' using errcode = '22023';
  end if;
  update public.purchase_orders set status = 'pending_approval', round = round + 1 where id = p_po;
  perform private.start_approval_stage(p_org, 'purchase_orders', p_po, 'po', p.total);
  return (select status from public.purchase_orders where id = p_po);
end;
$$;

-- ── Access ─────────────────────────────────────────────────────────────────
alter table public.po_payment_parts enable row level security;
alter table public.payment_plan_templates enable row level security;
create policy "procurement roles and Admins read payment schedules" on public.po_payment_parts for select to authenticated
  using (organization_id in (select private.my_payment_org_ids()));
create policy "procurement roles and Admins read payment plans" on public.payment_plan_templates for select to authenticated
  using (organization_id in (select private.my_payment_org_ids()));
create policy "the Procurement Manager and Admins add payment plans" on public.payment_plan_templates for insert to authenticated
  with check (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[]))
              and (select private.org_has_module(organization_id, 'procurement')));
create policy "the Procurement Manager and Admins change payment plans" on public.payment_plan_templates for update to authenticated
  using (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[]))
         and (select private.org_has_module(organization_id, 'procurement')))
  with check (organization_id in (select private.my_org_ids_with_role(array['admin', 'procurement_manager']::public.app_role[])));
revoke all on public.po_payment_parts, public.payment_plan_templates from anon, authenticated;
grant select on public.po_payment_parts, public.payment_plan_templates to authenticated;
grant insert (organization_id, name, parts, is_default, active), update (name, parts, is_default, active)
  on public.payment_plan_templates to authenticated;

revoke execute on function private.payment_plan_check(), private.write_payment_parts(uuid, uuid, numeric, jsonb),
  private.seed_payment_plans(uuid), private.po_start_payment_plan() from public, anon, authenticated;
-- The template check runs as the person saving a plan, so it needs this one.
revoke execute on function private.payment_parts_problem(jsonb, boolean, boolean) from public, anon;
grant execute on function private.payment_parts_problem(jsonb, boolean, boolean) to authenticated;
revoke execute on function public.set_po_payment_parts(uuid, uuid, jsonb) from public, anon;
grant execute on function public.set_po_payment_parts(uuid, uuid, jsonb) to authenticated;
revoke execute on function public.submit_purchase_order(uuid, uuid) from public, anon;
grant execute on function public.submit_purchase_order(uuid, uuid) to authenticated;
