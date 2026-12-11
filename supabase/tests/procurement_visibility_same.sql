-- AssetNXG v2 · speed review 11-12-2026: procurement visibility is the same
-- after 20261211090100_perf_procurement_visibility as before it.
--
-- For every member of every client, on the real data: the rows each
-- procurement table shows them through RLS must be exactly the rows the
-- original rules allow (private.can_see_requisition / can_see_payment and
-- the file functions, which the migration keeps). Read only: it changes
-- nothing and can run before and after the migration.
--
-- "RESULT: n passed, 0 failed" = good.

do $test$
declare
  m record;
  t text;
  expected uuid[];
  actual uuid[];
  passed int := 0;
  failed int := 0;
  report text := '';
  -- Each table with the original rule, as an expression over the alias x.
  rules constant jsonb := jsonb_build_object(
    'requisitions', 'private.can_see_requisition(x.organization_id, x.department_id, x.requester_id, x.id)',
    'requisition_items', 'exists (select 1 from public.requisitions r where r.id = x.requisition_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'quotations', 'exists (select 1 from public.requisitions r where r.id = x.requisition_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'purchase_orders', 'exists (select 1 from public.requisitions r where r.id = x.requisition_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'requisition_events', 'exists (select 1 from public.requisitions r where r.id = x.requisition_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'requisition_issues', 'exists (select 1 from public.requisitions r where r.id = x.requisition_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'service_checks', 'exists (select 1 from public.requisitions r where r.id = x.requisition_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'po_items', 'exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = x.po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'goods_receipts', 'exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = x.po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'po_document_checks', 'exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = x.po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'po_vendor_updates', 'exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = x.po_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'quotation_items', 'exists (select 1 from public.quotations q join public.requisitions r on r.id = q.requisition_id where q.id = x.quotation_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'goods_receipt_items', 'exists (select 1 from public.goods_receipts g join public.purchase_orders p on p.id = g.po_id join public.requisitions r on r.id = p.requisition_id where g.id = x.receipt_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'requisition_issue_items', 'exists (select 1 from public.requisition_issues i join public.requisitions r on r.id = i.requisition_id where i.id = x.issue_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id))',
    'approvals', '(x.entity_table = ''requisitions'' and exists (select 1 from public.requisitions r where r.id = x.entity_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)))'
      || ' or (x.entity_table = ''purchase_orders'' and exists (select 1 from public.purchase_orders p join public.requisitions r on r.id = p.requisition_id where p.id = x.entity_id and private.can_see_requisition(r.organization_id, r.department_id, r.requester_id, r.id)))'
      || ' or (x.entity_table = ''payment_requests'' and private.can_see_payment(x.organization_id, x.entity_id))',
    'payment_requests', 'x.organization_id in (select private.my_payment_org_ids()) or private.can_see_payment(x.organization_id, x.id)',
    'po_payments', 'x.organization_id in (select private.my_payment_org_ids()) or private.can_see_payment(x.organization_id, x.payment_request_id)',
    'payment_events', 'x.organization_id in (select private.my_payment_org_ids()) or private.can_see_payment(x.organization_id, x.payment_request_id)',
    'procurement_files', 'x.organization_id in (select private.my_procurement_desk_org_ids())'
      || ' or (x.entity_table = ''payment_requests'' and private.can_see_payment(x.organization_id, x.entity_id))'
      || ' or (x.entity_table = ''quotations'' and private.can_read_quotation_file(x.organization_id, x.entity_table, x.entity_id))'
      || ' or (x.entity_table = ''purchase_orders'' and x.kind = ''photo'' and private.can_read_po_photo(x.organization_id, x.entity_table, x.entity_id, x.kind))'
  );
begin
  for m in select organization_id, user_id from public.memberships order by organization_id, user_id loop
    -- This person, asking for this client (as the app does: x-org-id).
    perform set_config('request.headers', json_build_object('x-org-id', m.organization_id)::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', m.user_id, 'role', 'authenticated')::text, true);
    for t in select jsonb_object_keys(rules) loop
      -- What the original rule allows (read past RLS, as the table owner).
      execute 'reset role';
      execute format('select coalesce(array_agg(x.id order by x.id), ''{}'') from public.%I x where %s', t, rules ->> t) into expected;
      -- What RLS shows them now.
      execute 'set local role authenticated';
      execute format('select coalesce(array_agg(x.id order by x.id), ''{}'') from public.%I x', t) into actual;
      execute 'reset role';
      if expected = actual then
        passed := passed + 1;
      else
        failed := failed + 1;
        report := report || format('FAIL %s for member %s of %s: rule allows %s rows, RLS shows %s', t, m.user_id, m.organization_id, cardinality(expected), cardinality(actual)) || E'\n';
      end if;
    end loop;
  end loop;
  raise notice E'%\nRESULT: % passed, % failed', report, passed, failed;
  if failed > 0 then
    raise exception 'RESULT: % passed, % failed', passed, failed;
  end if;
end;
$test$;
