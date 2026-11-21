import type { AppModule } from "@/lib/modules";
import { ROLE_LABELS } from "@/lib/roles";
import type { Database } from "@/lib/supabase/database.types";

// Procurement (06 §B). Pure rules shared by the desk, the phone and tests;
// the database decides everything again.

type AppRole = Database["public"]["Enums"]["app_role"];
export type RequisitionStatus = Database["public"]["Enums"]["requisition_status"];

/** Roles that use the desk for procurement (owner, 19-11-2026). They see
 *  only the procurement pages; everything else stays Admin-only. */
export const PROCUREMENT_DESK_ROLES: readonly AppRole[] = [
  "procurement_manager",
  "procurement_executive",
  "accounts",
  "director",
  "dean",
  "quality_manager",
  "store_incharge",
  "security_supervisor",
];

/** Roles that see every requisition of the client (06 §B "Who sees a requisition"). */
export const SEES_ALL_REQUISITIONS: readonly AppRole[] = [
  "procurement_manager",
  "procurement_executive",
  "accounts",
  "director",
  "dean",
  "quality_manager",
];

export type DeskAccess = { admin: boolean; procurement: boolean };

/** What a member may open on the desk. Procurement pages need the module. */
export function deskAccess(roles: readonly AppRole[], modules: readonly AppModule[]): DeskAccess {
  return {
    admin: roles.includes("admin"),
    procurement: modules.includes("procurement") && roles.some((r) => PROCUREMENT_DESK_ROLES.includes(r)),
  };
}

export const canUseDesk = (a: DeskAccess) => a.admin || a.procurement;

export const PROCUREMENT_HOME = "/admin/procurement/requisitions";

export const REQUISITION_STATUS_LABEL: Record<RequisitionStatus, string> = {
  draft: "Draft",
  submitted: "With approvers",
  returned: "Sent back",
  need_approved: "Collecting quotes",
  spend_pending: "Spend approval",
  approved: "Approved",
  ordered: "Ordered",
  rejected: "Rejected",
  cancelled: "Withdrawn",
};

export type Tone = "neutral" | "info" | "warning" | "success" | "danger";

export const REQUISITION_STATUS_TONE: Record<RequisitionStatus, Tone> = {
  draft: "neutral",
  submitted: "info",
  returned: "warning",
  need_approved: "info",
  spend_pending: "info",
  approved: "success",
  ordered: "success",
  rejected: "danger",
  cancelled: "neutral",
};

/** The requester can still change it. */
export const isEditable = (s: RequisitionStatus) => s === "draft" || s === "returned";
/** The requester can still withdraw it. */
export const isWithdrawable = (s: RequisitionStatus) => s === "draft" || s === "submitted" || s === "returned" || s === "need_approved";

export type ApprovalStatus = "waiting" | "pending" | "approved" | "sent_back" | "rejected" | "cancelled";

export const APPROVAL_STATUS_LABEL: Record<ApprovalStatus, string> = {
  waiting: "Next",
  pending: "Waiting for a decision",
  approved: "Approved",
  sent_back: "Sent back",
  rejected: "Rejected",
  cancelled: "Not needed",
};

export const STAGE_LABEL = { need: "The need", spend: "The spend" } as const;
export const ROUTE_LABEL = { standard: "Standard", urgent: "Urgent" } as const;
export type Stage = keyof typeof STAGE_LABEL;
export type Route = keyof typeof ROUTE_LABEL;

/** Roles a step may name (Admin, Guest and the old "hod" role can't). */
export const STEP_ROLES: readonly AppRole[] = [
  "procurement_manager",
  "procurement_executive",
  "accounts",
  "director",
  "dean",
  "quality_manager",
  "store_incharge",
  "security_supervisor",
  "faculty",
  "technician",
  "housekeeping",
];

export type StepLike = {
  route: Route;
  stage: Stage;
  position: number;
  label: string;
  approverKind: "department_head" | "role";
  roles: readonly AppRole[];
  amountFrom: number | null;
  amountTo: number | null;
  active: boolean;
};

/** "Head of the requester's department" / "Accounts or Director / Principal". */
export function approverText(step: Pick<StepLike, "approverKind" | "roles">): string {
  if (step.approverKind === "department_head") return "Head of the requester's department";
  return step.roles.map((r) => ROLE_LABELS[r]).join(" or ");
}

// Band limits read better without paise: ₹1,00,000, ₹2,500.50.
const wholeAmount = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** "Any amount", "Under ₹1,00,000", "₹1,00,000 and above", "₹1,00,000 to under ₹5,00,000". */
export function bandText(from: number | null, to: number | null, symbol = "₹"): string {
  const m = (n: number) => `${symbol}${wholeAmount.format(n)}`;
  if (from === null && to === null) return "Any amount";
  if (from === null) return `Under ${m(to!)}`;
  if (to === null) return `${m(from)} and above`;
  return `${m(from)} to under ${m(to)}`;
}

const applies = (s: StepLike, amount: number) =>
  s.active && (s.amountFrom === null || amount >= s.amountFrom) && (s.amountTo === null || amount < s.amountTo);

/** The steps a request of this amount goes through, need stage then spend. */
export function chainFor(steps: readonly StepLike[], route: Route, amount: number): StepLike[] {
  const pick = (stage: Stage) =>
    steps.filter((s) => s.route === route && s.stage === stage && applies(s, amount)).sort((a, b) => a.position - b.position);
  return [...pick("need"), ...pick("spend")];
}

/**
 * The live preview on "Who approves what": the chain for each band of
 * amounts where it changes. "Under ₹1,00,000: HOD → PM → Accounts".
 */
export function bandPreview(steps: readonly StepLike[], route: Route, symbol = "₹"): { band: string; chain: string[] }[] {
  const mine = steps.filter((s) => s.route === route && s.active);
  const cuts = [...new Set(mine.flatMap((s) => [s.amountFrom, s.amountTo]).filter((n): n is number => n !== null && n > 0))].sort((a, b) => a - b);
  const starts = [0, ...cuts];
  const out: { from: number; to: number | null; chain: string[] }[] = [];
  starts.forEach((from, i) => {
    const to = starts[i + 1] ?? null;
    const chain = chainFor(mine, route, from).map((s) => s.label);
    const last = out[out.length - 1];
    if (last && last.chain.join("|") === chain.join("|")) last.to = to;
    else out.push({ from, to, chain });
  });
  return out.map((b) => ({ band: bandText(b.from === 0 ? null : b.from, b.to, symbol), chain: b.chain }));
}

/** A typed amount ("1,00,000", "250000.50") as a number, or null when blank. */
export function parseAmount(input: string): number | null | "bad" {
  const t = input.replace(/[,\s₹]/g, "");
  if (!t) return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(t)) return "bad";
  return Number(t);
}

export type ItemDraft = { description: string; specs: string; quantity: string; unit: string; estUnitCost: string };

/** What's wrong with one item line, or null. */
export function itemProblem(item: ItemDraft): string | null {
  if (!item.description.trim()) return "Say what is needed.";
  if (item.description.trim().length > 300) return "Keep the item under 300 characters.";
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(item.quantity.trim()) || Number(item.quantity) <= 0) return "Enter how many.";
  const cost = parseAmount(item.estUnitCost);
  if (cost === "bad") return "Enter the cost per unit as a number, or leave it blank.";
  return null;
}

/** The estimate: quantity × cost per unit, summed (blank cost = 0). */
export function itemsTotal(items: readonly ItemDraft[]): number {
  return Math.round(
    items.reduce((sum, i) => {
      const q = Number(i.quantity);
      const c = parseAmount(i.estUnitCost);
      return sum + (Number.isFinite(q) && typeof c === "number" ? q * c : 0);
    }, 0) * 100,
  ) / 100;
}

// ── Urgent (FL10) ─────────────────────────────────────────────────────────
export type UrgentBasis = "critical_item" | "dean_or_director";

export const URGENT_BASIS_LABEL: Record<UrgentBasis, string> = {
  critical_item: "A critical item",
  dean_or_director: "Asked for by the Dean or Director",
};

/** Hours since it was sent, for the 48-hour aim on urgent requests. */
export function hoursSince(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 3_600_000));
}

// ── Quotations ────────────────────────────────────────────────────────────
export type QuoteLineDraft = { requisitionItemId: string; unitPrice: string; taxPercent: string };

/** What's wrong with one quotation line, or null. */
export function quoteLineProblem(line: QuoteLineDraft): string | null {
  const price = parseAmount(line.unitPrice);
  if (price === null) return "Enter the price per unit.";
  if (price === "bad") return "Enter the price as a number, for example 1,250.50.";
  const t = line.taxPercent.replace(/[%\s]/g, "");
  if (t && (!/^\d{1,3}(\.\d{1,2})?$/.test(t) || Number(t) > 100)) return "Tax is a percentage from 0 to 100.";
  return null;
}

/** A quotation's totals as the database works them out: each line rounded,
 *  tax per line. */
export function quoteTotals(lines: readonly { quantity: number; unitPrice: number; taxPercent: number }[]): { subtotal: number; tax: number; total: number } {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  let subtotal = 0;
  let tax = 0;
  for (const l of lines) {
    const line = r2(l.unitPrice * l.quantity);
    subtotal += line;
    tax += r2((line * l.taxPercent) / 100);
  }
  return { subtotal: r2(subtotal), tax: r2(tax), total: r2(subtotal + tax) };
}

/** The lowest total among quotations that match the specification (the
 *  usual choice; the chooser can pick another with a reason). */
export function cheapestMatching<T extends { id: string; total: number; matchesSpec: boolean; status: string }>(quotes: readonly T[]): string | null {
  const live = quotes.filter((q) => q.status === "received" && q.matchesSpec);
  if (!live.length) return null;
  return live.reduce((a, b) => (b.total < a.total ? b : a)).id;
}

// ── Purchase orders (5.7) ─────────────────────────────────────────────────
export type PoStatus = Database["public"]["Enums"]["po_status"];

export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  draft: "Draft",
  issued: "Issued",
  acknowledged: "Acknowledged",
  part_received: "Part received",
  received: "Received",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const PO_STATUS_TONE: Record<PoStatus, Tone> = {
  draft: "neutral",
  issued: "info",
  acknowledged: "info",
  part_received: "warning",
  received: "success",
  closed: "success",
  cancelled: "neutral",
};

/** Still going ahead (not received in full, closed or cancelled). */
export const isOpenPo = (s: PoStatus) => s === "draft" || s === "issued" || s === "acknowledged" || s === "part_received";

// ── Invoices and payments (5.10) ─────────────────────────────────────────
export type InvoiceStatus = "received" | "mismatch" | "verified" | "forwarded" | "paid" | "cancelled";

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  received: "Received",
  mismatch: "Doesn't match",
  verified: "Verified",
  forwarded: "With Accounts",
  paid: "Paid",
  cancelled: "Cancelled",
};

export const INVOICE_STATUS_TONE: Record<InvoiceStatus, Tone> = {
  received: "neutral",
  mismatch: "warning",
  verified: "info",
  forwarded: "info",
  paid: "success",
  cancelled: "neutral",
};

export type PaymentMode = "neft" | "rtgs" | "imps" | "upi" | "cheque" | "cash" | "other";

export const PAYMENT_MODE_LABEL: Record<PaymentMode, string> = {
  neft: "NEFT",
  rtgs: "RTGS",
  imps: "IMPS",
  upi: "UPI",
  cheque: "Cheque",
  cash: "Cash",
  other: "Other",
};

/** An invoice line's amount with tax, as the database works it out. */
// Worked in whole numbers (thousandths of a unit, paise, hundredths of a
// percent) so halves round up as Postgres numeric does: 1.5 × 99.99 is
// 149.985, which floats would round down to 149.98.
export function invoiceLineTotal(quantity: number, unitPrice: number, taxPercent: number): number {
  const linePaise = Math.round((Math.round(quantity * 1000) * Math.round(unitPrice * 100)) / 1000);
  const taxPaise = Math.round((linePaise * Math.round(taxPercent * 100)) / 10000);
  return (linePaise + taxPaise) / 100;
}

// ── The store: store requests (5.11) and the monthly stock count (5.9) ─────
export type MaterialStatus = "open" | "part_issued" | "closed" | "cancelled";

export const MATERIAL_STATUS_LABEL: Record<MaterialStatus, string> = {
  open: "Waiting for the store",
  part_issued: "Part given",
  closed: "Closed",
  cancelled: "Withdrawn",
};

export const MATERIAL_STATUS_TONE: Record<MaterialStatus, Tone> = {
  open: "info",
  part_issued: "warning",
  closed: "success",
  cancelled: "neutral",
};

export const isOpenMaterialRequest = (s: MaterialStatus) => s === "open" || s === "part_issued";

/** What the store can still give on a line now: what is left to give, up to
 *  what is in stock. */
export function canGiveNow(quantity: number, issued: number, inStock: number): number {
  return Math.max(0, Math.min(quantity - issued, inStock));
}

/** What the store can't give (left to give beyond what is in stock): the
 *  quantity a requisition from the request asks for, as the database works it. */
export function shortOf(quantity: number, issued: number, inStock: number): number {
  return Math.max(0, quantity - issued - Math.max(0, inStock));
}

/** "November 2026" for a stock count's month (YYYY-MM-01). */
export function monthLabel(isoMonth: string): string {
  const [y, m] = isoMonth.split("-").map(Number);
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return y && m >= 1 && m <= 12 ? `${names[m - 1]} ${y}` : isoMonth;
}
