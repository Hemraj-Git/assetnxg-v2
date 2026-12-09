import type { PaymentStatus } from "@/lib/payments";
import type { PoStatus, RequisitionStatus } from "@/lib/procurement";

// Where a purchase stands, as a row of stages across the top of its window
// (owner, 10-12-2026): Request → Approval → Quotations → Purchase order →
// Received → Paid.

export type StageState = "done" | "current" | "todo" | "stopped";
export type Stage = { key: string; label: string; state: StageState };

const ORDER = ["request", "approval", "quotations", "order", "received", "paid"] as const;
const LABEL: Record<(typeof ORDER)[number], string> = {
  request: "Request",
  approval: "Approval",
  quotations: "Quotations",
  order: "Purchase order",
  received: "Received",
  paid: "Paid",
};

/** Which stage it is at (its index in ORDER), from the requisition's and its
 *  PO's status. A service is "Received" once the work is checked. */
function reached(req: RequisitionStatus, po: PoStatus | null): number {
  if (po === "closed") return 6;
  if (po === "received") return 5;
  if (po === "issued" || po === "acknowledged" || po === "part_received") return 4;
  if (po === "draft" || po === "pending_approval" || po === "approved") return 3;
  switch (req) {
    case "draft":
    case "returned":
      return 0;
    case "submitted":
      return 1;
    case "need_approved":
    case "selection_pending":
    case "spend_pending":
      return 2;
    case "approved":
      return 3;
    case "ordered":
      return 4;
    case "completed":
      return 6;
    default:
      return 0;
  }
}

/** The stages of a purchase: done up to where it is, the current one, then
 *  those to come. A rejected or withdrawn request stops at its stage. */
export function purchaseStages(req: RequisitionStatus, po: PoStatus | null): Stage[] {
  const at = reached(req, po === "cancelled" ? null : po);
  const stopped = req === "rejected" || req === "cancelled";
  return ORDER.map((key, i) => ({
    key,
    label: LABEL[key],
    state: i < at ? "done" : i === at ? (stopped ? "stopped" : "current") : "todo",
  }));
}

/** A payment request's own stages: asked for → approved → paid. */
export function paymentStages(status: PaymentStatus): Stage[] {
  const at = status === "paid" ? 3 : status === "approved" || status === "part_paid" ? 2 : 1;
  const stopped = status === "rejected" || status === "cancelled";
  return [
    { key: "asked", label: "Asked for", state: "done" },
    { key: "approved", label: "Approved", state: at > 1 ? "done" : stopped ? "stopped" : "current" },
    { key: "paid", label: status === "part_paid" ? "Part paid" : "Paid", state: at > 2 ? "done" : at === 2 ? "current" : "todo" },
  ];
}
