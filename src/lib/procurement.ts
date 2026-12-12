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
];

/** Roles that see every requisition of the client (06 §B "Who sees a requisition"). */
export const SEES_ALL_REQUISITIONS: readonly AppRole[] = [
  "procurement_manager",
  "procurement_executive",
  "accounts",
  "director",
  "dean",
];

/** The people in the procurement flow who see the assets (read only) and
 *  keep the inventory (owner, 10-12-2026). Whoever heads a department counts
 *  too (checked from the departments, not a role). Technicians, faculty and
 *  housekeeping don't. */
export const INVENTORY_ROLES: readonly AppRole[] = ["procurement_manager", "procurement_executive", "hod", "dean", "director", "accounts"];

/** Roles that open the procurement reports (owner, 01-12-2026). Every other report stays Admin-only. */
export const PROCUREMENT_REPORT_ROLES: readonly AppRole[] = ["procurement_manager", "accounts", "director", "dean"];

export type DeskAccess = {
  admin: boolean;
  /** The procurement roles: the whole flow. */
  procurement: boolean;
  reports: boolean;
  /** Sees the assets (read only) and keeps the inventory: Admins and
   *  INVENTORY_ROLES (a department head is added where it is known). */
  inventory: boolean;
  /** Any staff member (owner, 02-12-2026): their own requisitions, what waits for them, their assets to register. */
  staff: boolean;
  /** Heads a department (filled in for the menu; not a role). */
  hod?: boolean;
};

/** What a member may open on the desk. Procurement pages need the module. */
export function deskAccess(roles: readonly AppRole[], modules: readonly AppModule[]): DeskAccess {
  const admin = roles.includes("admin");
  return {
    admin,
    procurement: modules.includes("procurement") && roles.some((r) => PROCUREMENT_DESK_ROLES.includes(r)),
    reports: admin || (modules.includes("procurement") && roles.some((r) => PROCUREMENT_REPORT_ROLES.includes(r))),
    inventory: admin || roles.some((r) => INVENTORY_ROLES.includes(r)),
    staff: modules.includes("procurement") && roles.some((r) => r !== "guest" && r !== "admin"),
  };
}

export const canUseDesk = (a: DeskAccess) => a.admin || a.procurement || a.staff;

/** The AI assistant on the desk: Admins and the procurement roles. */
export const canUseAssistant = (a: DeskAccess) => a.admin || a.procurement;

export const PROCUREMENT_HOME = "/admin/procurement";

// The workflow (owner, 24-11-2026): HOD approves the need → quotations
// (standard) and the HOD selects one, or the PM selects the vendor (urgent)
// → PM, Dean, Director above ₹1,00,000 → PO, Accounts → vendor → received
// into stock → issued to the requester.
export const REQUISITION_STATUS_LABEL: Record<RequisitionStatus, string> = {
  draft: "Draft",
  submitted: "With the HOD",
  returned: "Sent back",
  need_approved: "With procurement",
  selection_pending: "With the HOD to select",
  spend_pending: "Being approved",
  approved: "Approved, PO next",
  ordered: "Ordered",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Withdrawn",
};

export type Tone = "neutral" | "info" | "warning" | "success" | "danger";

export const REQUISITION_STATUS_TONE: Record<RequisitionStatus, Tone> = {
  draft: "neutral",
  submitted: "info",
  returned: "warning",
  need_approved: "info",
  selection_pending: "info",
  spend_pending: "info",
  approved: "success",
  ordered: "success",
  completed: "success",
  rejected: "danger",
  cancelled: "neutral",
};

/** The requester can still change it. */
export const isEditable = (s: RequisitionStatus) => s === "draft" || s === "returned";
/** The requester can still withdraw it. */
export const isWithdrawable = (s: RequisitionStatus) =>
  s === "draft" || s === "submitted" || s === "returned" || s === "need_approved" || s === "selection_pending";

export type ApprovalStatus = "waiting" | "pending" | "approved" | "sent_back" | "rejected" | "cancelled";

export const APPROVAL_STATUS_LABEL: Record<ApprovalStatus, string> = {
  waiting: "Next",
  pending: "Waiting for a decision",
  approved: "Approved",
  sent_back: "Sent back",
  rejected: "Rejected",
  cancelled: "Not needed",
};

/** Stages on "Who approves what". */
export const STEP_STAGE_LABEL = { need: "The need", spend: "The purchase", po: "The purchase order", payment: "The payment" } as const;
/** Stages of a request's steps: the step stages plus the HOD's selection. */
export const STAGE_LABEL = { need: "The need", selection: "Selection", spend: "The purchase", po: "The purchase order", payment: "The payment" } as const;
export const ROUTE_LABEL = { standard: "Standard", urgent: "Urgent" } as const;
export type Stage = keyof typeof STEP_STAGE_LABEL;
export type ApprovalStage = keyof typeof STAGE_LABEL;
export type Route = keyof typeof ROUTE_LABEL;

/** Roles a step may name (Admin, Guest and the old "hod" role can't). */
export const STEP_ROLES: readonly AppRole[] = [
  "procurement_manager",
  "procurement_executive",
  "accounts",
  "director",
  "dean",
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

/** "Head of the requester's department" / "Accounts or Director". */
export function approverText(step: Pick<StepLike, "approverKind" | "roles">): string {
  if (step.approverKind === "department_head") return "Head of the requester's department";
  return step.roles.map((r) => ROLE_LABELS[r]).join(" or ");
}

// Band limits read better without paise: ₹1,00,000, ₹2,500.50. In the
// client's number format (en-IN groups the Indian way).
const wholeAmounts = new Map<string, Intl.NumberFormat>();
function wholeAmount(locale: string): Intl.NumberFormat {
  let f = wholeAmounts.get(locale);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    } catch {
      f = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
    }
    wholeAmounts.set(locale, f);
  }
  return f;
}

/** Bands read "above X, up to and including Y" (owner, 24-11-2026: the
 *  Director signs above ₹1,00,000, so exactly ₹1,00,000 stays with the Dean).
 *  "Any amount", "Up to ₹1,00,000", "Above ₹1,00,000", "Above ₹1,00,000, up to ₹5,00,000". */
export function bandText(from: number | null, to: number | null, symbol = "₹", locale = "en-IN"): string {
  const m = (n: number) => `${symbol}${wholeAmount(locale).format(n)}`;
  if (from === null && to === null) return "Any amount";
  if (from === null) return `Up to ${m(to!)}`;
  if (to === null) return `Above ${m(from)}`;
  return `Above ${m(from)}, up to ${m(to)}`;
}

const applies = (s: StepLike, amount: number) =>
  s.active && (s.amountFrom === null || amount > s.amountFrom) && (s.amountTo === null || amount <= s.amountTo);

/** The approval steps a request of this amount goes through: the need,
 *  then the purchase, then the purchase order (the same for both routes). */
export function chainFor(steps: readonly StepLike[], route: Route, amount: number): StepLike[] {
  const pick = (stage: Stage) =>
    steps
      .filter((s) => (stage === "po" || s.route === route) && s.stage === stage && applies(s, amount))
      .sort((a, b) => a.position - b.position);
  return [...pick("need"), ...pick("spend"), ...pick("po")];
}

/**
 * The live preview on "Who approves what": the chain for each band of
 * amounts where it changes. "Under ₹1,00,000: HOD → PM → Accounts".
 */
export function bandPreview(steps: readonly StepLike[], route: Route, symbol = "₹", locale = "en-IN"): { band: string; chain: string[] }[] {
  // Payments have their own steps and amounts, shown on their own.
  const mine = steps.filter((s) => s.stage !== "payment" && (s.route === route || s.stage === "po") && s.active);
  const cuts = [...new Set(mine.flatMap((s) => [s.amountFrom, s.amountTo]).filter((n): n is number => n !== null && n > 0))].sort((a, b) => a - b);
  // Bands (0, c1], (c1, c2], …, (ck, ∞): each is judged at an amount inside it.
  const starts = [0, ...cuts];
  const out: { from: number; to: number | null; chain: string[] }[] = [];
  starts.forEach((from, i) => {
    const to = starts[i + 1] ?? null;
    const chain = chainFor(mine, route, to ?? from + 0.01).map((s) => s.label);
    const last = out[out.length - 1];
    if (last && last.chain.join("|") === chain.join("|")) last.to = to;
    else out.push({ from, to, chain });
  });
  return out.map((b) => ({ band: bandText(b.from === 0 ? null : b.from, b.to, symbol, locale), chain: b.chain }));
}

/** A typed amount ("1,00,000", "250000.50", "₹ 2,500") as a number, or null
 *  when blank. A currency sign in front is ignored. */
export function parseAmount(input: string): number | null | "bad" {
  const t = input.replace(/[,\s]/g, "").replace(/^[^\d.-]+(?=[\d.])/, "");
  if (!t) return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(t)) return "bad";
  return Number(t);
}

// ── What is bought (owner, 28-11-2026) ───────────────────────────────────
/** A request is for goods or a service. */
export type RequestKind = "goods" | "service";
/** Goods items are assets (installed and tracked) or consumables (used up). */
export type ItemType = "asset" | "consumable" | "service";
export const REQUEST_KIND_LABEL: Record<RequestKind, string> = { goods: "Goods", service: "Service" };
export const ITEM_TYPE_LABEL: Record<ItemType, string> = { asset: "Asset", consumable: "Consumable", service: "Service" };
export const ITEM_TYPE_HINT: Record<ItemType, string> = {
  asset: "Installed and tracked, e.g. an AC or a table. You register each one when you get it.",
  consumable: "Used up, e.g. toner or diesel.",
  service: "Work done by a vendor, e.g. painting or deep cleaning.",
};
export const isRequestKind = (v: unknown): v is RequestKind => v === "goods" || v === "service";
export const isItemType = (v: unknown): v is ItemType => v === "asset" || v === "consumable" || v === "service";

export type ItemDraft = {
  description: string;
  specs: string;
  quantity: string;
  unit: string;
  estUnitCost: string;
  /** Goods: asset or consumable (default consumable). Service requests: service. */
  itemType?: ItemType;
  /** Services: a room on an older request. Not asked for since 01-12-2026; kept when it is edited. */
  roomId?: string;
};

/** What's wrong with one item line, or null. Assets are whole units (one
 *  asset each); consumables and services take up to 2 decimals (150.5 L). */
export function itemProblem(item: ItemDraft): string | null {
  if (!item.description.trim()) return "Say what is needed.";
  if (item.description.trim().length > 300) return "Keep the item under 300 characters.";
  const q = item.quantity.trim();
  if (item.itemType === "asset") {
    if (!/^\d{1,9}$/.test(q) || Number(q) <= 0) return "Enter how many, as a whole number (assets are counted one by one).";
  } else if (!/^\d{1,9}(\.\d{1,2})?$/.test(q) || Number(q) <= 0) {
    return "Enter how many, as a number (up to 2 decimals).";
  }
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

/** Urgent requests aim to close within 48 hours of being sent. */
export const URGENT_AIM_HOURS = 48;

/** The urgent clock in plain words. It stops once the request is closed:
 *  "Sent 5 hours ago (aim: closed within 48)", "Past 48 hours: sent 50
 *  hours ago", "Done in 31 hours". */
export function urgentClock(sentAt: string, closedAt: string | null, now: Date): { text: string; late: boolean } {
  if (closedAt) {
    const h = hoursSince(sentAt, new Date(closedAt));
    return { text: `Done in ${h} ${h === 1 ? "hour" : "hours"}`, late: h > URGENT_AIM_HOURS };
  }
  const h = hoursSince(sentAt, now);
  return h > URGENT_AIM_HOURS
    ? { text: `Past ${URGENT_AIM_HOURS} hours: sent ${h} hours ago`, late: true }
    : { text: `Sent ${h} ${h === 1 ? "hour" : "hours"} ago (aim: closed within ${URGENT_AIM_HOURS})`, late: false };
}

/** One spend approval step ("Who approves what"), for saying who approves
 *  a selection before it is made. Bands: above amountFrom, up to amountTo. */
export type SpendStep = { label: string; amountFrom: number | null; amountTo: number | null };

/** "It then goes for approval: Procurement Manager → Dean → Director." */
export function describeSpendChain(steps: readonly SpendStep[], amount: number): string {
  const apply = steps.filter((s) => (s.amountFrom === null || amount > s.amountFrom) && (s.amountTo === null || amount <= s.amountTo));
  if (apply.length === 0) return "No further approval is needed: the purchase order comes next.";
  return `It then goes for approval: ${apply.map((s) => s.label).join(" → ")}.`;
}

/** A quotation whose "valid until" has passed (both ISO dates). */
export function quoteExpired(validUntil: string | null, today: string): boolean {
  return validUntil !== null && validUntil < today;
}

/** What a send-back does at each stage, for the person sending it back. */
export function sendBackText(stage: ApprovalStage | null, urgent: boolean): string {
  if (stage === "selection") return "It goes back to the Procurement Executive to collect more quotations.";
  if (stage === "spend") return urgent ? "It goes back to the Procurement Manager to select the vendor again." : "It goes back to the HOD to select a quotation again.";
  if (stage === "po") return "It goes back to the Procurement Manager as a draft.";
  return "It goes back to the requester to change and send again.";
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
  pending_approval: "With Accounts",
  approved: "Approved by Accounts",
  issued: "Sent to the vendor",
  acknowledged: "Acknowledged",
  part_received: "Part received",
  received: "Received",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const PO_STATUS_TONE: Record<PoStatus, Tone> = {
  draft: "neutral",
  pending_approval: "info",
  approved: "success",
  issued: "info",
  acknowledged: "info",
  part_received: "warning",
  received: "success",
  closed: "success",
  cancelled: "neutral",
};

/** Still going ahead: received ones too, until everything is issued and paid
 *  (owner, 01-12-2026: an order closes only once it is fully paid). */
export const isOpenPo = (s: PoStatus) =>
  s === "draft" || s === "pending_approval" || s === "approved" || s === "issued" || s === "acknowledged" || s === "part_received" || s === "received";

// ── Vendor updates between the PO going out and receiving (owner, 28-11-2026) ─
export const VENDOR_UPDATE_KINDS = ["confirmed", "dispatched", "partly_dispatched", "delayed", "new_date", "work_started", "work_done", "note"] as const;
export type VendorUpdateKind = (typeof VENDOR_UPDATE_KINDS)[number];
export const VENDOR_UPDATE_LABEL: Record<VendorUpdateKind, string> = {
  confirmed: "Confirmed the order",
  dispatched: "Dispatched",
  partly_dispatched: "Partly dispatched",
  delayed: "Delayed",
  new_date: "New delivery date",
  work_started: "Work started",
  work_done: "Work done",
  note: "Note",
};
/** The kinds that fit the order: work started / done are for a service. */
export function vendorUpdateKinds(kind: RequestKind): VendorUpdateKind[] {
  return VENDOR_UPDATE_KINDS.filter((k) => kind === "service" || (k !== "work_started" && k !== "work_done"));
}

// ── PO terms and the SoMS PO layout (owner, 28-11-2026) ──────────────────
export const PAYMENT_MODES = ["cash", "neft_rtgs", "upi", "online_banking", "cheque"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE_LABEL: Record<PaymentMode, string> = {
  cash: "Cash",
  neft_rtgs: "NEFT / RTGS",
  upi: "UPI",
  online_banking: "Online banking",
  cheque: "Cheque",
};
export const DELIVERY_METHODS = ["vendor_delivers", "courier", "we_collect", "on_site"] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];
export const DELIVERY_METHOD_LABEL: Record<DeliveryMethod, string> = {
  vendor_delivers: "The vendor delivers",
  courier: "By courier",
  we_collect: "We collect",
  on_site: "On site (a service)",
};
export type CheckHeading = "delivery" | "invoice" | "service";
export const CHECK_HEADING_LABEL: Record<CheckHeading, string> = {
  delivery: "Delivery requirement",
  invoice: "Invoice requirement",
  service: "Service requirement",
};
export type PoCheck = { heading: CheckHeading; label: string };
/** A stored checklist, read leniently. */
export function readChecklist(raw: unknown): PoCheck[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) =>
    x && typeof x === "object" && typeof (x as PoCheck).label === "string" && ["delivery", "invoice", "service"].includes((x as PoCheck).heading)
      ? [{ heading: (x as PoCheck).heading, label: (x as PoCheck).label }]
      : [],
  );
}
export type TermSection = "terms" | "delivery" | "payment";
export const TERM_SECTION_LABEL: Record<TermSection, string> = {
  delivery: "Delivery terms",
  payment: "Payment terms",
  terms: "Terms and conditions",
};
