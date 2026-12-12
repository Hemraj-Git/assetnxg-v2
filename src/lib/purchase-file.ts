import type { NextStep } from "@/lib/next-step";
import type { ApprovalStage, PoStatus, RequestKind, RequisitionStatus } from "@/lib/procurement";

// The purchase file (owner, 10-12-2026): one page per purchase, from the
// request to the last payment. Pure rules for its journey bar, "who has it
// now", and the tasks that wait for the person looking at it, so the page and
// the tests agree.

// ── Journey ──────────────────────────────────────────────────────────────

export type JourneyKey = "request" | "quotations" | "approval" | "order" | "delivery" | "payment" | "done";
export type JourneyState = "done" | "current" | "todo" | "stopped";
export type JourneyStep = { key: JourneyKey; label: string; state: JourneyState; note: string };

export type JourneyInput = {
  status: RequisitionStatus;
  /** The purchase order going ahead (not cancelled), if any. */
  poStatus: PoStatus | null;
  kind: RequestKind;
  urgent: boolean;
  /** Payments are shown (procurement roles and Admins; never requesters or HODs). */
  showPayments: boolean;
  /** Where a rejected or withdrawn request stopped. */
  stoppedAt?: JourneyKey;
  /** One short line under each step. */
  notes?: Partial<Record<JourneyKey, string>>;
};

const WITH_VENDOR: readonly PoStatus[] = ["issued", "acknowledged", "part_received", "received"];

export function journeyKeys(showPayments: boolean): JourneyKey[] {
  return showPayments
    ? ["request", "quotations", "approval", "order", "delivery", "payment", "done"]
    : ["request", "quotations", "approval", "order", "delivery", "done"];
}

/** The step it is at, or "all" when every step is done. */
export function journeyAt(i: Pick<JourneyInput, "status" | "poStatus" | "showPayments" | "stoppedAt">): JourneyKey | "all" {
  switch (i.status) {
    case "rejected":
    case "cancelled":
      return i.stoppedAt ?? "request";
    case "draft":
    case "returned":
    case "submitted":
      return "request";
    case "need_approved":
    case "selection_pending":
      return "quotations";
    case "spend_pending":
      return "approval";
    case "approved":
      return "order";
    case "ordered":
      return i.poStatus && WITH_VENDOR.includes(i.poStatus) ? "delivery" : i.poStatus === "closed" ? "delivery" : "order";
    case "completed":
      return i.poStatus === "closed" || !i.showPayments ? "all" : "payment";
    default:
      return "request";
  }
}

export function purchaseJourney(i: JourneyInput): JourneyStep[] {
  const keys = journeyKeys(i.showPayments);
  const at = journeyAt(i);
  const index = at === "all" ? keys.length : keys.indexOf(at);
  const stopped = i.status === "rejected" || i.status === "cancelled";
  const label = (k: JourneyKey) =>
    k === "quotations" && i.urgent ? "Vendor" : k === "delivery" && i.kind === "service" ? "Work check" : LABEL[k];
  return keys.map((key, n) => ({
    key,
    label: label(key),
    state: n < index ? "done" : n === index ? (stopped ? "stopped" : "current") : "todo",
    note: i.notes?.[key] ?? "",
  }));
}

/** Where a rejected or withdrawn request stopped, from its latest round of
 *  approvals: a spend refusal stops at Approval, a selection refusal (or one
 *  after quotations came in) at Quotations, anything earlier at Request. */
export function stoppedAtOf(r: {
  status: RequisitionStatus;
  steps: readonly { stage: ApprovalStage; status: string; round: number }[];
  liveQuotations: number;
}): JourneyKey | undefined {
  if (r.status !== "rejected" && r.status !== "cancelled") return undefined;
  const round = Math.max(0, ...r.steps.map((s) => s.round));
  const latest = r.steps.filter((s) => s.round === round);
  const needDone = latest.some((s) => s.stage === "need" && s.status === "approved");
  const hasSpend = latest.some((s) => s.stage === "spend");
  const rejected = r.steps.find((s) => s.status === "rejected")?.stage;
  if (rejected === "spend" || (rejected === undefined && hasSpend)) return "approval";
  if (rejected === "selection" || (rejected === undefined && (r.liveQuotations > 0 || needDone))) return "quotations";
  return "request";
}

const LABEL: Record<JourneyKey, string> = {
  request: "Request",
  quotations: "Quotations",
  approval: "Approval",
  order: "Order",
  delivery: "Delivery",
  payment: "Payment",
  done: "Done",
};

// ── Who has it now ───────────────────────────────────────────────────────

export type WhoInput = {
  status: RequisitionStatus;
  poStatus: PoStatus | null;
  kind: RequestKind;
  urgent: boolean;
  /** The approval step waiting for a decision, e.g. "Dean". */
  currentStep: string | null;
  requesterName: string;
  /** A delivery recorded and not yet marked received. */
  hasDraftReceipt: boolean;
  /** Received and not yet in the inventory. */
  toStock: number;
  /** In the inventory and not yet issued. */
  toIssue: number;
  serviceCheck: "waiting" | "done" | "not_satisfactory" | null;
  documentsPending: number;
  /** DD-MM-YYYY. */
  expectedOn: string | null;
};

/** One plain sentence: who has it now, for anyone whose turn it isn't. */
export function whoIsNext(w: WhoInput): string {
  switch (w.status) {
    case "draft":
      return "A draft: not sent for approval yet.";
    case "returned":
      return `Sent back to ${w.requesterName} to change.`;
    case "submitted":
      return `Waiting for ${w.currentStep ?? "the HOD"} to approve the need.`;
    case "need_approved":
      return w.urgent ? "With the Procurement Manager, to choose the vendor." : "With the Procurement Executive, collecting quotations.";
    case "selection_pending":
      // The step is named "Select a quotation (Head of department)": say only who.
      return `Waiting for ${w.currentStep?.match(/\(([^)]+)\)\s*$/)?.[1] ?? w.currentStep ?? "the HOD"} to select a quotation.`;
    case "spend_pending":
      return `Waiting for ${w.currentStep ?? "approval"}.`;
    case "approved":
      // Its purchase order is written before the request counts as ordered.
      return w.poStatus ? orderedText(w) : "With the Procurement Manager, to write the purchase order.";
    case "ordered":
      return orderedText(w);
    case "completed":
      return w.poStatus === "closed" ? "Completed and fully paid." : "Completed. The purchase order stays open until it is paid.";
    case "rejected":
      return "Rejected.";
    case "cancelled":
      return "Withdrawn.";
    default:
      return "";
  }
}

function orderedText(w: WhoInput): string {
  switch (w.poStatus) {
    case null:
      return "With the Procurement Manager, to write the purchase order.";
    case "draft":
      return "With the Procurement Manager: the purchase order is a draft.";
    case "pending_approval":
      return "Waiting for Accounts to approve the purchase order.";
    case "approved":
      return "Approved by Accounts: to be sent to the vendor.";
    default:
      break;
  }
  if (w.kind === "service") {
    if (w.poStatus === "received") return w.documentsPending ? "Work accepted. Documents still to come from the vendor." : "Work accepted.";
    if (w.serviceCheck === "waiting") return `Waiting for ${w.requesterName} to check the work.`;
    if (w.serviceCheck === "not_satisfactory") return "Not satisfactory: with the Procurement Executive to get it fixed.";
    if (w.serviceCheck === "done") return "Work accepted: to be marked received.";
    return "With the vendor, doing the work.";
  }
  if (w.hasDraftReceipt) return "A delivery is waiting to be marked received.";
  if (w.toStock > 0) return "Received goods are waiting to go into the inventory.";
  if (w.toIssue > 0) return `Ready to issue to ${w.requesterName}.`;
  if (w.poStatus === "received") return w.documentsPending ? "Received. Documents still to come from the vendor." : "Received and issued.";
  return `With the vendor${w.expectedOn ? `: expected by ${w.expectedOn}` : ""}.`;
}

// ── My tasks ─────────────────────────────────────────────────────────────

export type SectionKey = "request" | "quotations" | "approvals" | "order" | "delivery" | "documents" | "payments" | "rating";

export type TaskKey =
  | "decide_need"
  | "select"
  | "decide_spend"
  | "send_draft"
  | "quotes"
  | "po_generate"
  | "po_submit"
  | "po_approve"
  | "po_send"
  | "check_work"
  | "mark_received"
  | "stock"
  | "issue"
  | "service_fix"
  | "service_mark"
  | "service_ask"
  | "receive"
  | "register"
  | "documents"
  | "approve_payment"
  | "pay"
  | "ask_payment"
  | "rate";

export type MyTask = { key: TaskKey; title: string; section: SectionKey };

export type TaskInput = {
  status: RequisitionStatus;
  /** I raised it. */
  mine: boolean;
  /** The approval waiting for me, if any, by stage. */
  myStage: ApprovalStage | null;
  /** What my role brings (from nextStep): quotations, the urgent vendor, the PO. */
  roleStep: NextStep | null;
  kind: RequestKind;
  requesterName: string;
  poStatus: PoStatus | null;
  /** The Procurement Manager. */
  isPm: boolean;
  /** The Procurement Executive or Manager. */
  canAct: boolean;
  /** Accounts' approval of the PO waits for me. */
  poMyApproval: boolean;
  hasDraftReceipt: boolean;
  /** Something ordered is not fully accepted yet. */
  toReceive: boolean;
  toStock: number;
  toIssue: number;
  serviceCheck: "waiting" | "done" | "not_satisfactory" | null;
  documentsPending: number;
  /** Assets issued to me and not yet registered. */
  toRegisterMine: number;
  /** Parts due and not yet asked for (shown to the Manager). */
  partsToAsk: number;
  /** Payment requests on this PO waiting for my approval. */
  paymentsToApprove: number;
  /** Payments approved and not fully paid, for Accounts. */
  paymentsToPay: number;
  /** The request is completed, the vendor not yet rated, and I may rate it. */
  rateDue: boolean;
};

/** What waits for me on this purchase, most pressing first. The first one is
 *  the Next step panel; the rest are listed under it. */
export function myTasks(t: TaskInput): MyTask[] {
  const out: MyTask[] = [];
  const add = (key: TaskKey, title: string, section: SectionKey) => out.push({ key, title, section });
  if (t.myStage === "need") add("decide_need", "Your turn: approve the need", "request");
  if (t.myStage === "selection") add("select", "Your turn: compare and select a quotation", "quotations");
  if (t.myStage === "spend") add("decide_spend", "Your turn: approve this purchase", "approvals");
  if (t.mine && (t.status === "draft" || t.status === "returned"))
    add("send_draft", t.status === "draft" ? "Your draft: send it for approval" : "Sent back to you: change it and send it again", "request");
  if (t.roleStep && t.roleStep.key !== "approve" && t.roleStep.key !== "select") {
    if (t.roleStep.key === "po") add("po_generate", "Every approval is in: generate the purchase order", "order");
    else add("quotes", `Your turn: ${lowerFirst(t.roleStep.label)}`, "quotations");
  }
  const po = t.poStatus;
  if (po) {
    if (t.isPm && po === "draft") add("po_submit", "The purchase order is a draft: send it to Accounts", "order");
    if (t.poMyApproval && po === "pending_approval") add("po_approve", "Your turn: approve the purchase order", "order");
    if (t.canAct && po === "approved") add("po_send", "Send the purchase order to the vendor", "order");
  }
  if (t.mine && t.serviceCheck === "waiting") add("check_work", "Your turn: check the work", "delivery");
  // Payments before the store work: the Manager also does the Executive's
  // work, but asking for a due payment is theirs alone.
  if (t.paymentsToApprove > 0) add("approve_payment", `Your turn: approve ${t.paymentsToApprove === 1 ? "a payment" : `${t.paymentsToApprove} payments`}`, "payments");
  if (t.paymentsToPay > 0) add("pay", `A payment is approved: record ${t.paymentsToPay === 1 ? "it" : "them"}`, "payments");
  if (t.isPm && t.partsToAsk > 0) add("ask_payment", `A payment is due: ask for ${t.partsToAsk === 1 ? "it" : `the ${t.partsToAsk} parts`}`, "payments");
  const sent = po !== null && WITH_VENDOR.includes(po);
  if (t.canAct && sent && t.kind === "goods") {
    if (t.hasDraftReceipt) add("mark_received", "Check the delivery and mark it received", "delivery");
    if (t.toStock > 0) add("stock", "Add the received goods to the inventory", "delivery");
    if (t.toIssue > 0) add("issue", `Issue the goods to ${t.requesterName}`, "delivery");
  }
  if (t.canAct && sent && t.kind === "service" && po !== "received") {
    if (t.serviceCheck === "not_satisfactory") add("service_fix", "Not satisfactory: get it fixed, then ask again", "delivery");
    if (t.serviceCheck === "done") add("service_mark", "The work is accepted: mark it received", "delivery");
  }
  if (t.mine && t.toRegisterMine > 0) add("register", `Register the asset${t.toRegisterMine === 1 ? "" : "s"} you received (${t.toRegisterMine})`, "delivery");
  if (t.canAct && t.status === "ordered" && t.documentsPending > 0 && (po === "part_received" || po === "received" || t.serviceCheck === "done"))
    add("documents", `Documents still to receive (${t.documentsPending})`, "documents");
  // Waiting on the vendor: listed after anything that can be done now.
  if (t.canAct && sent && t.kind === "goods" && !t.hasDraftReceipt && t.toReceive) add("receive", "Record the goods when they arrive", "delivery");
  if (t.canAct && sent && t.kind === "service" && po !== "received" && t.serviceCheck !== "waiting" && t.serviceCheck !== "not_satisfactory" && t.serviceCheck !== "done")
    add("service_ask", "When the vendor says the work is done, ask the requester to check it", "delivery");
  if (t.rateDue) add("rate", "Rate the vendor", "rating");
  return out;
}

/** Tasks that wait on someone else (the vendor) rather than on me now. */
export const WAITING_ON_VENDOR: readonly TaskKey[] = ["receive", "service_ask"];

function lowerFirst(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

/** Where the page opens: the section of my first task, or of the step it is at. */
export function startSection(tasks: readonly MyTask[], at: JourneyKey | "all"): SectionKey {
  if (tasks[0] && !WAITING_ON_VENDOR.includes(tasks[0].key)) return tasks[0].section;
  const bySTEP: Record<JourneyKey, SectionKey> = {
    request: "request",
    quotations: "quotations",
    approval: "approvals",
    order: "order",
    delivery: "delivery",
    payment: "payments",
    done: "rating",
  };
  return at === "all" ? "payments" : bySTEP[at];
}

// ── The HOD changes items (owner, 10-12-2026) ────────────────────────────

/** An item as the HOD edits it. */
export type ItemDraftEdit = { quantity: string; description: string; specs: string };
/** What the HOD changed on one item (only those fields), for the database. */
export type ItemEdit = { id: string; quantity?: string; description?: string; specs?: string };

const QTY = /^\d{1,9}(\.\d{1,2})?$/;

/** What changed on one item, or null. */
export function itemChange(item: { id: string; quantity: number; description: string; specs: string | null }, d: ItemDraftEdit): ItemEdit | null {
  const out: ItemEdit = { id: item.id };
  if (d.quantity.trim() !== "" && Number(d.quantity) !== Number(item.quantity)) out.quantity = d.quantity.trim();
  if (d.description.trim() !== item.description) out.description = d.description.trim();
  if ((d.specs.trim() || null) !== (item.specs ?? null)) out.specs = d.specs.trim();
  return Object.keys(out).length > 1 ? out : null;
}

/** A problem with one item's draft, or null. */
export function itemProblemText(item: { itemType: string }, d: ItemDraftEdit): string | null {
  if (!QTY.test(d.quantity.trim()) || Number(d.quantity) <= 0) return "Enter how many (up to 2 decimals).";
  if (item.itemType === "asset" && !Number.isInteger(Number(d.quantity))) return "Assets are whole units.";
  if (!d.description.trim()) return "Say what is needed.";
  if (d.description.trim().length > 300) return "Up to 300 characters.";
  if (d.specs.trim().length > 1000) return "Keep the specification under 1,000 characters.";
  return null;
}

