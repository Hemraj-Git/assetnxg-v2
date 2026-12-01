import "server-only";

import { dayBoundsUtc, todayIso } from "@/lib/dates";
import { loadPeopleNames } from "@/lib/people-names";
import { lineValue, type AnalyticsPoLine, type AnalyticsRequisition } from "@/lib/procurement-analytics";
import type { ItemType } from "@/lib/procurement";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** One PO line for the purchase register. */
export type RegisterLine = AnalyticsPoLine & {
  poCode: string;
  requisitionCode: string;
  requester: string | null;
  vendor: string;
  description: string;
  category: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxPercent: number;
};

/** Requests raised and POs sent between two ISO dates (the client's days),
 *  as far as RLS lets this person see. */
export async function loadProcurementAnalytics(
  supabase: Supabase,
  orgId: string,
  timeZone: string,
  from: string,
  to: string,
  only: { department?: string; type?: "" | ItemType } = {},
): Promise<{ requisitions: AnalyticsRequisition[]; lines: RegisterLine[] }> {
  const start = dayBoundsUtc(from, timeZone).from;
  const end = dayBoundsUtc(to, timeZone).to;
  const day = (ts: string) => todayIso(timeZone, new Date(ts));
  let requests = supabase
    .from("requisitions")
    .select("id, code, department_id, requester_id, status, urgent, created_at, closed_at, requisition_items(item_type)")
    .eq("organization_id", orgId)
    .gte("created_at", start)
    .lte("created_at", end);
  if (only.department) requests = requests.eq("department_id", only.department);
  const [reqs, pos, depts] = await Promise.all([
    requests.limit(5000),
    supabase
      .from("purchase_orders")
      .select("id, code, requisition_id, vendor_id, issued_at, status")
      .eq("organization_id", orgId)
      .not("issued_at", "is", null)
      .neq("status", "cancelled")
      .gte("issued_at", start)
      .lte("issued_at", end)
      .limit(5000),
    supabase.from("departments").select("id, name").eq("organization_id", orgId),
  ]);
  if (reqs.error || pos.error) throw new Error(`Could not load procurement figures: ${(reqs.error ?? pos.error)!.message}`);
  const deptName = new Map((depts.data ?? []).map((d) => [d.id, d.name]));
  const poRows = pos.data ?? [];
  const poIds = poRows.map((p) => p.id);
  const reqIds = [...new Set(poRows.map((p) => p.requisition_id))];
  const vendorIds = [...new Set(poRows.map((p) => p.vendor_id))];
  const [items, poReqs, vendors] = await Promise.all([
    poIds.length
      ? supabase.from("po_items").select("po_id, requisition_item_id, description, quantity, unit, unit_price, tax_percent, line_total").in("po_id", poIds)
      : Promise.resolve({ data: [] as { po_id: string; requisition_item_id: string | null; description: string; quantity: number; unit: string; unit_price: number; tax_percent: number; line_total: number }[] }),
    reqIds.length
      ? supabase.from("requisitions").select("id, code, department_id, requester_id").in("id", reqIds)
      : Promise.resolve({ data: [] as { id: string; code: string; department_id: string; requester_id: string | null }[] }),
    vendorIds.length ? supabase.from("vendors").select("id, name").in("id", vendorIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const reqItemIds = [...new Set((items.data ?? []).flatMap((i) => (i.requisition_item_id ? [i.requisition_item_id] : [])))];
  const reqItems = reqItemIds.length ? ((await supabase.from("requisition_items").select("id, item_type, spare_id").in("id", reqItemIds)).data ?? []) : [];
  const spareIds = [...new Set(reqItems.flatMap((i) => (i.spare_id ? [i.spare_id] : [])))];
  const spares = spareIds.length ? ((await supabase.from("spares").select("id, sub_category_id").in("id", spareIds)).data ?? []) : [];
  const subIds = [...new Set(spares.map((s) => s.sub_category_id))];
  const subs = subIds.length ? ((await supabase.from("sub_categories").select("id, name, category_id").in("id", subIds)).data ?? []) : [];
  const catIds = [...new Set(subs.map((s) => s.category_id))];
  const cats = catIds.length ? ((await supabase.from("categories").select("id, name").in("id", catIds)).data ?? []) : [];
  const people = [...new Set((poReqs.data ?? []).flatMap((r) => (r.requester_id ? [r.requester_id] : [])))];
  const personName = await loadPeopleNames(supabase, people);

  const reqById = new Map((poReqs.data ?? []).map((r) => [r.id, r]));
  const poById = new Map(poRows.map((p) => [p.id, p]));
  const vendorName = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
  const itemById = new Map(reqItems.map((i) => [i.id, i]));
  const spareSub = new Map(spares.map((s) => [s.id, s.sub_category_id]));
  const subById = new Map(subs.map((s) => [s.id, s]));
  const catName = new Map(cats.map((c) => [c.id, c.name]));

  const lines: RegisterLine[] = (items.data ?? []).flatMap((i) => {
    const po = poById.get(i.po_id);
    const r = po ? reqById.get(po.requisition_id) : undefined;
    if (!po || !r || !po.issued_at) return [];
    if (only.department && r.department_id !== only.department) return [];
    const ri = i.requisition_item_id ? itemById.get(i.requisition_item_id) : undefined;
    if (only.type && (ri?.item_type ?? "consumable") !== only.type) return [];
    const sub = ri?.spare_id ? subById.get(spareSub.get(ri.spare_id) ?? "") : undefined;
    return [
      {
        department: deptName.get(r.department_id) ?? "—",
        itemType: (ri?.item_type === "asset" || ri?.item_type === "service" ? ri.item_type : "consumable") as ItemType,
        value: lineValue(Number(i.line_total), Number(i.tax_percent)),
        sentOn: day(po.issued_at),
        poCode: po.code,
        requisitionCode: r.code,
        requester: r.requester_id ? (personName.get(r.requester_id) ?? null) : null,
        vendor: vendorName.get(po.vendor_id) ?? "—",
        description: i.description,
        category: sub ? `${catName.get(sub.category_id) ?? ""} › ${sub.name}` : null,
        quantity: Number(i.quantity),
        unit: i.unit,
        unitPrice: Number(i.unit_price),
        taxPercent: Number(i.tax_percent),
      },
    ];
  });
  return {
    // A request counts under a type when any of its items is of that type.
    requisitions: (reqs.data ?? []).filter((q) => !only.type || (q.requisition_items ?? []).some((i) => i.item_type === only.type)).map((q) => ({
      id: q.id,
      department: deptName.get(q.department_id) ?? "—",
      status: q.status,
      urgent: q.urgent,
      createdOn: day(q.created_at),
      closedOn: q.closed_at ? day(q.closed_at) : null,
    })),
    lines,
  };
}
