import "server-only";

import { loadPeopleNames } from "@/lib/people-names";
import type { DashInput, DashPo, DashRequisition } from "@/lib/procurement-dashboard";
import { loadPartsToRequest, loadPayments } from "@/lib/payments-server";
import { loadPurchaseOrders } from "@/lib/purchase-orders-server";
import { loadRequisitions } from "@/lib/requisitions-server";
import type { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type AppRole = Database["public"]["Enums"]["app_role"];

export type DashEvent = { id: string; at: string; summary: string; actorName: string | null; requisitionId: string; requisitionCode: string };

/** Everything the procurement dashboard needs, read as the person (RLS
 *  decides what they see, so every count is theirs). */
export async function loadProcurementDashboard(
  supabase: Supabase,
  orgId: string,
  me: string,
  roles: readonly AppRole[],
  /** Today, ISO, in the client's time zone. */
  today: string,
): Promise<{ input: DashInput; events: DashEvent[] }> {
  const [reqs, pos, extra, quotes, closed, rounds, receipts, settings, events, checks, units, payments, due, documents, evaluations, toAsk] = await Promise.all([
    loadRequisitions(supabase, orgId),
    loadPurchaseOrders(supabase, orgId),
    supabase.from("requisition_items").select("id, requisition_id, issued_qty").eq("organization_id", orgId),
    supabase.from("quotations").select("requisition_id").eq("organization_id", orgId).eq("status", "received"),
    supabase.from("requisitions").select("id, closed_at").eq("organization_id", orgId).eq("status", "completed"),
    supabase.from("purchase_orders").select("id, round").eq("organization_id", orgId),
    supabase
      .from("goods_receipts")
      .select("id, status, po_id, goods_receipt_items(po_item_id, accepted_qty, stocked_at)")
      .eq("organization_id", orgId)
      .neq("status", "cancelled"),
    supabase.from("procurement_settings").select("min_quotes").eq("organization_id", orgId).maybeSingle(),
    supabase.from("requisition_events").select("id, at, summary, actor_id, requisition_id").eq("organization_id", orgId).order("at", { ascending: false }).limit(12),
    supabase.from("service_checks").select("po_id, status, asked_at, requisition_id").eq("organization_id", orgId).order("asked_at", { ascending: false }),
    supabase.from("issued_units").select("requester_id").eq("organization_id", orgId).is("registered_at", null),
    loadPayments(supabase, orgId),
    roles.includes("procurement_manager") ? loadPartsToRequest(supabase, orgId, today) : Promise.resolve([]),
    supabase.from("po_document_checks").select("po_id").eq("organization_id", orgId).eq("status", "pending"),
    supabase.from("vendor_evaluations").select("po_id").eq("organization_id", orgId),
    supabase.from("purchase_orders").select("id, requisition_id").eq("organization_id", orgId).not("evaluation_asked_at", "is", null),
  ]);

  const quoteCount = new Map<string, number>();
  for (const x of quotes.data ?? []) quoteCount.set(x.requisition_id, (quoteCount.get(x.requisition_id) ?? 0) + 1);
  const closedAt = new Map((closed.data ?? []).map((r) => [r.id, r.closed_at]));
  const roundOf = new Map((rounds.data ?? []).map((p) => [p.id, p.round]));
  const poOf = new Map<string, string>();
  for (const p of pos) if (p.status !== "cancelled") poOf.set(p.requisitionId, p.id);

  // Goods in the inventory per requisition line, against what was issued.
  const openPoIds = pos.filter((p) => p.status !== "cancelled").map((p) => p.id);
  const poItems = openPoIds.length
    ? await supabase.from("po_items").select("id, requisition_item_id").in("po_id", openPoIds)
    : { data: [] as { id: string; requisition_item_id: string | null }[] };
  const reqItemOf = new Map((poItems.data ?? []).map((l) => [l.id, l.requisition_item_id]));
  const stocked = new Map<string, number>();
  let receiptsToMark = 0;
  let linesToStock = 0;
  for (const g of receipts.data ?? []) {
    if (g.status === "draft") receiptsToMark += 1;
    if (g.status !== "signed") continue;
    for (const l of g.goods_receipt_items ?? []) {
      if (Number(l.accepted_qty) <= 0) continue;
      if (!l.stocked_at) {
        linesToStock += 1;
        continue;
      }
      const item = reqItemOf.get(l.po_item_id);
      if (item) stocked.set(item, (stocked.get(item) ?? 0) + Number(l.accepted_qty));
    }
  }
  const ordered = new Set(reqs.filter((r) => r.status === "ordered").map((r) => r.id));
  const toIssue = new Set<string>();
  for (const i of extra.data ?? []) {
    if (ordered.has(i.requisition_id) && (stocked.get(i.id) ?? 0) > Number(i.issued_qty)) toIssue.add(i.requisition_id);
  }

  // Services with a vendor: what each one is waiting for (its latest check).
  const latest = new Map<string, string>();
  for (const c of checks.data ?? []) if (!latest.has(c.po_id)) latest.set(c.po_id, c.status);
  const requesterOf = new Map(reqs.map((r) => [r.id, r.requesterId]));
  const services = { toAsk: 0, notSatisfactory: 0, toMark: 0, mineToCheck: 0 };
  for (const p of pos) {
    if (p.kind !== "service" || !["issued", "acknowledged", "part_received"].includes(p.status)) continue;
    const s = latest.get(p.id);
    if (!s) services.toAsk += 1;
    else if (s === "not_satisfactory") services.notSatisfactory += 1;
    else if (s === "done") services.toMark += 1;
    else if (requesterOf.get(p.requisitionId) === me) services.mineToCheck += 1;
  }

  // Payments, documents and evaluations (owner, 01-12-2026).
  const paise = (n: number) => Math.round(n * 100);
  const mine = payments.filter((p) => p.myApprovalId);
  const toPay = payments.filter((p) => p.status === "approved" || p.status === "part_paid");
  const orderedPos = new Set(pos.filter((p) => ordered.has(p.requisitionId) && p.status !== "cancelled").map((p) => p.id));
  const evaluated = new Set((evaluations.data ?? []).map((e) => e.po_id));

  const requisitions: DashRequisition[] = reqs.map((r) => ({
    id: r.id,
    status: r.status,
    urgent: r.urgent,
    estimatedTotal: r.estimatedTotal,
    requesterId: r.requesterId,
    myApprovalId: r.myApprovalId,
    myStage: r.myStage,
    liveQuotes: quoteCount.get(r.id) ?? 0,
    askedMore: r.askedMore,
    hasPo: poOf.has(r.id),
    submittedAt: r.submittedAt,
    closedAt: closedAt.get(r.id) ?? null,
  }));
  const dashPos: DashPo[] = pos.map((p) => ({ id: p.id, status: p.status, total: p.total, issuedAt: p.issuedAt, myApprovalId: p.myApprovalId, round: roundOf.get(p.id) ?? 0 }));

  const codeOf = new Map(reqs.map((r) => [r.id, r.code]));
  const names = await loadPeopleNames(supabase, (events.data ?? []).map((e) => e.actor_id));
  return {
    input: {
      me,
      roles,
      minQuotes: settings.data?.min_quotes ?? 2,
      requisitions,
      pos: dashPos,
      receiptsToMark,
      linesToStock,
      toIssue: toIssue.size,
      services,
      toRegister: { mine: (units.data ?? []).filter((u) => u.requester_id === me).length, all: (units.data ?? []).length },
      payments: {
        toRequest: { count: due.length, amount: due.reduce((n, d) => n + paise(d.left), 0) / 100 },
        sentBack: payments.filter((p) => p.status === "sent_back").length,
        mine: { count: mine.length, amount: mine.reduce((n, p) => n + paise(p.amount), 0) / 100 },
        toPay: { count: toPay.length, amount: toPay.reduce((n, p) => n + paise(p.amount) - paise(p.paid), 0) / 100 },
      },
      documentsToCheck: (documents.data ?? []).filter((d) => orderedPos.has(d.po_id)).length,
      // Never the requester's own order.
      toEvaluate: (toAsk.data ?? []).filter((p) => !evaluated.has(p.id) && requesterOf.get(p.requisition_id) !== me).length,
      now: new Date().toISOString(),
    },
    events: (events.data ?? []).map((e) => ({
      id: e.id,
      at: e.at,
      summary: e.summary,
      actorName: e.actor_id ? (names.get(e.actor_id) ?? "Someone who has left") : null,
      requisitionId: e.requisition_id,
      requisitionCode: codeOf.get(e.requisition_id) ?? "",
    })),
  };
}
