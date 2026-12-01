-- Procurement (owner, 01-12-2026), part 4: the vendor is evaluated once the
-- requisition is completed. Run after 20261201120000.
--
-- The Procurement Executive or Manager rates six criteria from 1 to 5, with
-- remarks. One evaluation per PO; the Manager can correct it. Never by the
-- person who raised the requisition. It doesn't block anything.
--
-- Changes to what is live:
--   * new table vendor_evaluations;
--   * two new columns on purchase_orders (evaluation_asked_at,
--     evaluation_reminded_on);
--   * a new trigger on requisitions: the task when one completes;
--   * a daily job, evaluation-reminders.
-- No existing row is changed; requests already completed get no task.

create table public.vendor_evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  po_id uuid not null unique references public.purchase_orders (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  quality smallint not null check (quality between 1 and 5),
  price smallint not null check (price between 1 and 5),
  delivery smallint not null check (delivery between 1 and 5),
  support smallint not null check (support between 1 and 5),
  compliance smallint not null check (compliance between 1 and 5),
  past_performance smallint not null check (past_performance between 1 and 5),
  average numeric(3, 2) generated always as
    (round((quality + price + delivery + support + compliance + past_performance)::numeric / 6, 2)) stored,
  remarks text not null check (length(trim(remarks)) between 1 and 1000),
  evaluated_by uuid references public.profiles (id) on delete set null,
  evaluated_at timestamptz not null default now(),
  corrected_by uuid references public.profiles (id) on delete set null,
  corrected_at timestamptz
);
create index vendor_evaluations_vendor on public.vendor_evaluations (vendor_id);
create index vendor_evaluations_org on public.vendor_evaluations (organization_id);
comment on table public.vendor_evaluations is 'The vendor rated on six criteria (1-5) after a PO is completed. Owner, 01-12-2026.';

create trigger vendor_evaluations_audit after insert or update or delete on public.vendor_evaluations
  for each row execute function private.audit_row();

alter table public.purchase_orders
  add column evaluation_asked_at timestamptz,
  add column evaluation_reminded_on date;

create function public.save_vendor_evaluation(p_org uuid, p_po uuid, p_ratings jsonb, p_remarks text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
  r public.requisitions;
  e public.vendor_evaluations;
  k text;
  v_remarks text := nullif(left(trim(coalesce(p_remarks, '')), 1000), '');
  v_id uuid;
begin
  if not private.handles_quotations(p_org) then
    raise exception 'Only the Procurement Executive or Manager evaluates a vendor.' using errcode = '42501';
  end if;
  select * into p from public.purchase_orders where id = p_po and organization_id = p_org for update;
  if not found then
    raise exception 'That purchase order no longer exists.' using errcode = '22023';
  end if;
  select * into r from public.requisitions where id = p.requisition_id;
  if r.status <> 'completed' then
    raise exception 'The vendor is evaluated once the requisition is completed.' using errcode = '22023';
  end if;
  if r.requester_id is not distinct from (select auth.uid()) then
    raise exception 'You raised this requisition, so someone else evaluates the vendor.' using errcode = '42501';
  end if;
  foreach k in array array['quality', 'price', 'delivery', 'support', 'compliance', 'past_performance'] loop
    if coalesce(p_ratings ->> k, '') !~ '^[1-5]$' then
      raise exception 'Rate every criterion from 1 to 5.' using errcode = '22023';
    end if;
  end loop;
  if v_remarks is null then
    raise exception 'Write your remarks.' using errcode = '22023';
  end if;
  select * into e from public.vendor_evaluations where po_id = p_po for update;
  if found then
    if not private.has_role(p_org, 'procurement_manager') then
      raise exception 'It has been evaluated. Only the Procurement Manager corrects an evaluation.' using errcode = '42501';
    end if;
    update public.vendor_evaluations
    set quality = (p_ratings ->> 'quality')::smallint, price = (p_ratings ->> 'price')::smallint,
        delivery = (p_ratings ->> 'delivery')::smallint, support = (p_ratings ->> 'support')::smallint,
        compliance = (p_ratings ->> 'compliance')::smallint, past_performance = (p_ratings ->> 'past_performance')::smallint,
        remarks = v_remarks, corrected_by = (select auth.uid()), corrected_at = now()
    where id = e.id;
    return e.id;
  end if;
  insert into public.vendor_evaluations (organization_id, po_id, vendor_id, quality, price, delivery, support, compliance, past_performance, remarks, evaluated_by)
  values (p_org, p_po, p.vendor_id, (p_ratings ->> 'quality')::smallint, (p_ratings ->> 'price')::smallint,
          (p_ratings ->> 'delivery')::smallint, (p_ratings ->> 'support')::smallint, (p_ratings ->> 'compliance')::smallint,
          (p_ratings ->> 'past_performance')::smallint, v_remarks, (select auth.uid()))
  returning id into v_id;
  -- The requester reads this history, so it doesn't say the rating.
  perform private.log_requisition_event(p_org, r.id, 'vendor_evaluated', 'The vendor was evaluated', 'purchase_orders', p.id, null);
  return v_id;
end;
$$;

-- The task, once the requisition completes.
create function private.ask_vendor_evaluation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select x.id, x.code, v.name as vendor into p
    from public.purchase_orders x left join public.vendors v on v.id = x.vendor_id
    where x.requisition_id = new.id and x.status <> 'cancelled' limit 1;
    if p.id is not null then
      update public.purchase_orders set evaluation_asked_at = now() where id = p.id;
      perform private.notify_roles(new.organization_id, array['procurement_executive', 'procurement_manager']::public.app_role[], new.requester_id,
        'procurement_task', 'Evaluate the vendor: ' || p.code, coalesce(p.vendor, 'The vendor') || ' · ' || new.title, 'purchase_orders', p.id, p.code);
    end if;
  end if;
  return null;
end;
$$;
create trigger requisitions_ask_vendor_evaluation after update of status on public.requisitions
  for each row execute function private.ask_vendor_evaluation();

create function private.remind_vendor_evaluations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n integer := 0;
begin
  for x in
    select p.id, p.code, p.organization_id, r.requester_id, r.title, v.name as vendor
    from public.purchase_orders p
    join public.organizations o on o.id = p.organization_id and o.status = 'active'
    join public.requisitions r on r.id = p.requisition_id
    left join public.vendors v on v.id = p.vendor_id
    where p.evaluation_asked_at < now() - interval '2 days'
      and (p.evaluation_reminded_on is null or p.evaluation_reminded_on < private.org_today(p.organization_id))
      and not exists (select 1 from public.vendor_evaluations e where e.po_id = p.id)
      and private.org_has_module(p.organization_id, 'procurement')
    for update of p skip locked
  loop
    perform private.notify_roles(x.organization_id, array['procurement_executive', 'procurement_manager']::public.app_role[], x.requester_id,
      'procurement_task', 'Still to evaluate: ' || x.code, coalesce(x.vendor, 'The vendor') || ' · ' || x.title, 'purchase_orders', x.id, x.code);
    update public.purchase_orders set evaluation_reminded_on = private.org_today(x.organization_id) where id = x.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
select cron.schedule('evaluation-reminders', '30 3 * * *', 'select private.remind_vendor_evaluations()');

alter table public.vendor_evaluations enable row level security;
create policy "procurement roles and Admins read vendor evaluations" on public.vendor_evaluations for select to authenticated
  using (organization_id in (select private.my_payment_org_ids()));
revoke all on public.vendor_evaluations from anon, authenticated;
grant select on public.vendor_evaluations to authenticated;

revoke execute on function private.ask_vendor_evaluation(), private.remind_vendor_evaluations() from public, anon, authenticated;
revoke execute on function public.save_vendor_evaluation(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.save_vendor_evaluation(uuid, uuid, jsonb, text) to authenticated;
