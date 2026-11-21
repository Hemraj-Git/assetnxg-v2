-- Fix: the alias in the "not counted yet" check clashed with the loop record.
create or replace function public.finish_stock_count(p_org uuid, p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.stock_counts;
  l record;
  q int;
  v_n int := 0;
  v_left int;
  v_user uuid;
  v_month text;
begin
  if not private.handles_store(p_org) then
    raise exception 'Only the Store In-charge or the Procurement Executive or Manager counts the stock.' using errcode = '42501';
  end if;
  select * into c from public.stock_counts where id = p_id and organization_id = p_org for update;
  if not found or c.status <> 'counting' then
    raise exception 'This count is finished.' using errcode = '22023';
  end if;
  select count(*) into v_left from public.stock_count_lines y where y.count_id = p_id and y.counted is null;
  if v_left > 0 then
    raise exception 'Count every item first: % not counted yet.', v_left using errcode = '22023';
  end if;
  for l in
    select x.id, x.spare_id, x.counted, x.reason, s.code as spare_code, s.name
    from public.stock_count_lines x join public.spares s on s.id = x.spare_id
    where x.count_id = p_id order by s.code
  loop
    select s.quantity into q from public.spares s where s.id = l.spare_id for update;
    if l.counted <> q then
      if l.reason is null then
        raise exception 'Say why % (%) differs: counted %, the system has %.', l.name, l.spare_code, l.counted, q using errcode = '22023';
      end if;
      insert into public.stock_movements (organization_id, spare_id, reason, counted, note)
      values (p_org, l.spare_id, 'adjusted', l.counted, left(c.code || ': ' || l.reason, 200));
      v_n := v_n + 1;
    end if;
    update public.stock_count_lines set system_qty = q, difference = l.counted - q where id = l.id;
  end loop;
  update public.stock_counts set status = 'finished', differences = v_n, finished_by = (select auth.uid()), finished_at = now() where id = p_id;

  v_month := to_char(c.month, 'FMMonth YYYY');
  for v_user in
    select m.user_id from public.memberships m
    where m.organization_id = p_org and m.roles && array['procurement_manager', 'admin']::public.app_role[]
      and private.is_staff_member(p_org, m.user_id) and m.user_id is distinct from (select auth.uid())
  loop
    perform private.notify(p_org, v_user, 'stock_count_finished', 'Stock count done: ' || v_month,
      case when v_n = 0 then 'Everything matched.' when v_n = 1 then '1 item differed and was corrected.' else v_n || ' items differed and were corrected.' end,
      'stock_counts', p_id, c.code);
  end loop;
  return v_n;
end;
$$;
