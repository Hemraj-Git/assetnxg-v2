import "server-only";

import { loadPeopleNames } from "@/lib/people-names";
import type { MaterialStatus, RequisitionStatus } from "@/lib/procurement";
import type { createClient } from "@/lib/supabase/server";

// The store (06 §B 5.11, 5.9): store requests and the monthly stock count.
// RLS decides which rows each person sees.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type MaterialRequestRow = {
  id: string;
  code: string;
  status: MaterialStatus;
  departmentName: string;
  requesterId: string | null;
  requesterName: string;
  purpose: string;
  neededBy: string | null;
  createdAt: string;
  lineCount: number;
  /** Units still to give across the lines. */
  outstanding: number;
};

export type MaterialLine = {
  id: string;
  lineNo: number;
  spareId: string;
  spareCode: string;
  spareName: string;
  quantity: number;
  issued: number;
  inStock: number;
};

export type MaterialRequestDetail = MaterialRequestRow & {
  lines: MaterialLine[];
  closedNote: string | null;
  closedAt: string | null;
  closedByName: string | null;
  /** The requisition raised for what the store couldn't give, if one is going. */
  requisition: { id: string; code: string; status: RequisitionStatus } | null;
};

const MR_COLUMNS = "id, code, status, department_id, requester_id, purpose, needed_by, created_at, closed_note, closed_at, closed_by, material_request_items(quantity, issued_qty)";

export async function loadMaterialRequests(supabase: Supabase, orgId: string, opts: { mine?: string } = {}): Promise<MaterialRequestRow[]> {
  let q = supabase.from("material_requests").select(MR_COLUMNS).eq("organization_id", orgId).order("created_at", { ascending: false }).limit(2000);
  if (opts.mine) q = q.eq("requester_id", opts.mine);
  const [{ data, error }, depts] = await Promise.all([q, supabase.from("departments").select("id, name").eq("organization_id", orgId)]);
  if (error) throw new Error(`Could not load store requests: ${error.message}`);
  const rows = data ?? [];
  const dept = new Map((depts.data ?? []).map((d) => [d.id, d.name]));
  const names = await loadPeopleNames(supabase, rows.map((r) => r.requester_id));
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    status: r.status as MaterialStatus,
    departmentName: dept.get(r.department_id) ?? "A department",
    requesterId: r.requester_id,
    requesterName: r.requester_id ? (names.get(r.requester_id) ?? "Someone who has left") : "Someone who has left",
    purpose: r.purpose,
    neededBy: r.needed_by,
    createdAt: r.created_at,
    lineCount: r.material_request_items.length,
    outstanding: r.material_request_items.reduce((s, l) => s + l.quantity - l.issued_qty, 0),
  }));
}

export async function loadMaterialRequest(supabase: Supabase, orgId: string, id: string): Promise<MaterialRequestDetail | null> {
  const { data: r } = await supabase.from("material_requests").select(MR_COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (!r) return null;
  const [lines, dept, req] = await Promise.all([
    supabase.from("material_request_items").select("id, line_no, spare_id, quantity, issued_qty, spares(code, name, quantity)").eq("request_id", id).order("line_no"),
    supabase.from("departments").select("name").eq("id", r.department_id).maybeSingle(),
    supabase
      .from("requisitions")
      .select("id, code, status")
      .eq("organization_id", orgId)
      .eq("source", "material_request")
      .eq("source_id", id)
      .not("status", "in", "(cancelled,rejected)")
      .limit(1)
      .maybeSingle(),
  ]);
  if (lines.error) throw new Error(`Could not load the store request: ${lines.error.message}`);
  const names = await loadPeopleNames(supabase, [r.requester_id, r.closed_by]);
  const person = (u: string | null) => (u ? (names.get(u) ?? "Someone who has left") : null);
  return {
    id: r.id,
    code: r.code,
    status: r.status as MaterialStatus,
    departmentName: dept.data?.name ?? "A department",
    requesterId: r.requester_id,
    requesterName: person(r.requester_id) ?? "Someone who has left",
    purpose: r.purpose,
    neededBy: r.needed_by,
    createdAt: r.created_at,
    lineCount: r.material_request_items.length,
    outstanding: r.material_request_items.reduce((s, l) => s + l.quantity - l.issued_qty, 0),
    closedNote: r.closed_note,
    closedAt: r.closed_at,
    closedByName: person(r.closed_by),
    requisition: req.data ? { id: req.data.id, code: req.data.code, status: req.data.status as RequisitionStatus } : null,
    lines: (lines.data ?? []).map((l) => ({
      id: l.id,
      lineNo: l.line_no,
      spareId: l.spare_id,
      spareCode: l.spares?.code ?? "",
      spareName: l.spares?.name ?? "A spare",
      quantity: l.quantity,
      issued: l.issued_qty,
      inStock: l.spares?.quantity ?? 0,
    })),
  };
}

/** The store's list for picking items on a request. */
export type StoreItem = { id: string; code: string; name: string; inStock: number };

export async function loadStoreItems(supabase: Supabase, orgId: string): Promise<StoreItem[]> {
  const { data, error } = await supabase.from("spares").select("id, code, name, quantity").eq("organization_id", orgId).order("name").limit(5000);
  if (error) throw new Error(`Could not load the store's items: ${error.message}`);
  return (data ?? []).map((s) => ({ id: s.id, code: s.code, name: s.name, inStock: s.quantity }));
}

// ── Stock counts ──────────────────────────────────────────────────────────
export type StockCountRow = {
  id: string;
  code: string;
  month: string;
  status: "counting" | "finished";
  differences: number;
  lines: number;
  counted: number;
  startedByName: string | null;
  finishedAt: string | null;
  finishedByName: string | null;
};

export type StockCountLine = {
  spareId: string;
  spareCode: string;
  spareName: string;
  whereKept: string | null;
  /** While counting: what the system has now. Finished: what it had then. */
  systemQty: number;
  counted: number | null;
  difference: number | null;
  reason: string | null;
};

export type StockCountDetail = StockCountRow & { items: StockCountLine[] };

const SC_COLUMNS = "id, code, month, status, differences, started_by, finished_at, finished_by, stock_count_lines(counted)";

const toRow = (c: { id: string; code: string; month: string; status: string; differences: number; started_by: string | null; finished_at: string | null; finished_by: string | null; stock_count_lines: { counted: number | null }[] }, names: Map<string, string>): StockCountRow => ({
  id: c.id,
  code: c.code,
  month: c.month,
  status: c.status === "finished" ? "finished" : "counting",
  differences: c.differences,
  lines: c.stock_count_lines.length,
  counted: c.stock_count_lines.filter((l) => l.counted !== null).length,
  startedByName: c.started_by ? (names.get(c.started_by) ?? "Someone who has left") : null,
  finishedAt: c.finished_at,
  finishedByName: c.finished_by ? (names.get(c.finished_by) ?? "Someone who has left") : null,
});

export async function loadStockCounts(supabase: Supabase, orgId: string): Promise<StockCountRow[]> {
  const { data, error } = await supabase.from("stock_counts").select(SC_COLUMNS).eq("organization_id", orgId).order("month", { ascending: false }).limit(240);
  if (error) throw new Error(`Could not load stock counts: ${error.message}`);
  const rows = data ?? [];
  const names = await loadPeopleNames(supabase, rows.flatMap((c) => [c.started_by, c.finished_by]));
  return rows.map((c) => toRow(c, names));
}

export async function loadStockCount(supabase: Supabase, orgId: string, id: string): Promise<StockCountDetail | null> {
  const { data: c } = await supabase.from("stock_counts").select(SC_COLUMNS).eq("organization_id", orgId).eq("id", id).maybeSingle();
  if (!c) return null;
  const [lines, names] = await Promise.all([
    supabase.from("stock_count_lines").select("spare_id, system_qty, counted, difference, reason, spares(code, name, quantity, storage_note, rooms(name))").eq("count_id", id),
    loadPeopleNames(supabase, [c.started_by, c.finished_by]),
  ]);
  if (lines.error) throw new Error(`Could not load the stock count: ${lines.error.message}`);
  const finished = c.status === "finished";
  const items = (lines.data ?? [])
    .map((l) => ({
      spareId: l.spare_id,
      spareCode: l.spares?.code ?? "",
      spareName: l.spares?.name ?? "A spare",
      whereKept: [l.spares?.rooms?.name, l.spares?.storage_note].filter(Boolean).join(" · ") || null,
      systemQty: finished ? l.system_qty : (l.spares?.quantity ?? l.system_qty),
      counted: l.counted,
      difference: l.difference,
      reason: l.reason,
    }))
    .sort((a, b) => a.spareCode.localeCompare(b.spareCode));
  return { ...toRow(c, names), items };
}
