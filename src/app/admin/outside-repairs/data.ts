import "server-only";

import type { RepairOutcome, RepairScope, RepairSentBy, RepairStatus } from "@/lib/outside-repairs";
import { FORMER_MEMBER, loadPeopleNames } from "@/lib/people-names";
import type { createClient } from "@/lib/supabase/server";
import type { WorkKind, WorkStatus } from "@/lib/work-orders";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type RepairRow = {
  id: string;
  code: string;
  jobId: string;
  jobCode: string | null;
  jobTitle: string | null;
  assetCode: string | null;
  assetName: string | null;
  scope: RepairScope;
  componentName: string | null;
  fault: string | null;
  sentBy: RepairSentBy;
  vendorId: string;
  vendorName: string;
  sentOn: string;
  expectedBackOn: string;
  dispatchRef: string | null;
  vendorRef: string | null;
  estimatedCost: number | null;
  hasDispatchPhoto: boolean;
  status: RepairStatus;
  returnedOn: string | null;
  outcome: RepairOutcome | null;
  actualCost: number | null;
  returnRemarks: string | null;
  hasReturnPhoto: boolean;
  recordedByName: string | null;
  returnedByName: string | null;
  overdueNotified: boolean;
};

/** An open preventive or corrective job something can be sent from. */
export type SendableJob = { id: string; code: string | null; title: string; kind: WorkKind; assetCode: string | null; assetName: string | null };
export type Vendor = { id: string; code: string; name: string };

export async function loadVendors(supabase: Supabase, orgId: string): Promise<Vendor[]> {
  const { data, error } = await supabase.from("vendors").select("id, code, name").eq("organization_id", orgId);
  if (error) throw new Error(`Could not load vendors: ${error.message}`);
  return (data ?? []).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** Open maintenance jobs (newest first) for "Send for repair" on the register. */
export async function loadSendableJobs(supabase: Supabase, orgId: string): Promise<SendableJob[]> {
  const { data, error } = await supabase
    .from("work_orders")
    .select("id, code, title, kind, status, asset_id")
    .eq("organization_id", orgId)
    .in("kind", ["preventive", "corrective"])
    .in("status", ["scheduled", "in_progress"] satisfies WorkStatus[])
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`Could not load jobs: ${error.message}`);
  const assetIds = [...new Set((data ?? []).map((j) => j.asset_id).filter((x): x is string => Boolean(x)))];
  const a = assetIds.length ? await supabase.from("assets").select("id, code, name").in("id", assetIds) : { data: [] };
  const asset = new Map((a.data ?? []).map((x) => [x.id, x]));
  return (data ?? []).map((j) => {
    const ast = j.asset_id ? asset.get(j.asset_id) : undefined;
    return { id: j.id, code: j.code, title: j.title, kind: j.kind, assetCode: ast?.code ?? null, assetName: ast?.name ?? null };
  });
}

/** This client's outside repairs, newest first (RLS: Admins see all, a
 *  technician those of their jobs; Outside repairs module). */
export async function loadRepairs(supabase: Supabase, orgId: string): Promise<RepairRow[]> {
  const { data, error } = await supabase
    .from("outside_repairs")
    .select(
      "id, code, work_order_id, asset_id, scope, component_name, fault, sent_by, vendor_id, sent_on, expected_back_on, dispatch_ref, vendor_ref, estimated_cost, dispatch_photo, status, returned_on, outcome, actual_cost, return_remarks, return_photo, recorded_by, returned_by, overdue_notified_at",
    )
    .eq("organization_id", orgId)
    .order("sent_on", { ascending: false })
    .order("code", { ascending: false })
    .limit(5000);
  if (error || !data) throw new Error(`Could not load outside repairs: ${error?.message ?? "no data"}`);

  const ids = (key: "work_order_id" | "asset_id" | "vendor_id") => [...new Set(data.map((r) => r[key]).filter((x): x is string => Boolean(x)))];
  const [w, a, v, names] = await Promise.all([
    ids("work_order_id").length ? supabase.from("work_orders").select("id, code, title").in("id", ids("work_order_id")) : Promise.resolve({ data: [] }),
    ids("asset_id").length ? supabase.from("assets").select("id, code, name").in("id", ids("asset_id")) : Promise.resolve({ data: [] }),
    ids("vendor_id").length ? supabase.from("vendors").select("id, name").in("id", ids("vendor_id")) : Promise.resolve({ data: [] }),
    loadPeopleNames(supabase, data.flatMap((r) => [r.recorded_by, r.returned_by])),
  ]);
  const job = new Map((w.data ?? []).map((x) => [x.id, x]));
  const asset = new Map((a.data ?? []).map((x) => [x.id, x]));
  const vendor = new Map((v.data ?? []).map((x) => [x.id, x.name]));
  const who = (id: string | null) => (id ? (names.get(id) ?? FORMER_MEMBER) : null);

  return data.map((r) => {
    const j = job.get(r.work_order_id);
    const ast = r.asset_id ? asset.get(r.asset_id) : undefined;
    return {
      id: r.id,
      code: r.code,
      jobId: r.work_order_id,
      jobCode: j?.code ?? null,
      jobTitle: j?.title ?? null,
      assetCode: ast?.code ?? null,
      assetName: ast?.name ?? null,
      scope: r.scope,
      componentName: r.component_name,
      fault: r.fault,
      sentBy: r.sent_by,
      vendorId: r.vendor_id,
      vendorName: vendor.get(r.vendor_id) ?? "—",
      sentOn: r.sent_on,
      expectedBackOn: r.expected_back_on,
      dispatchRef: r.dispatch_ref,
      vendorRef: r.vendor_ref,
      estimatedCost: r.estimated_cost,
      hasDispatchPhoto: Boolean(r.dispatch_photo),
      status: r.status,
      returnedOn: r.returned_on,
      outcome: r.outcome,
      actualCost: r.actual_cost,
      returnRemarks: r.return_remarks,
      hasReturnPhoto: Boolean(r.return_photo),
      recordedByName: who(r.recorded_by),
      returnedByName: who(r.returned_by),
      overdueNotified: Boolean(r.overdue_notified_at),
    };
  });
}
