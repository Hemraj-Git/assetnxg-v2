import type { ApprovalStage, RequisitionStatus } from "@/lib/procurement";
import type { Database } from "@/lib/supabase/database.types";

// What a person has to do next on a requisition (owner, 02-12-2026): the list
// of "Waiting for me". Approvals and selections as the database hands them
// out, the Executive's quotations, and the Manager's urgent vendor and
// purchase order. Pure, so the list, the menu's number and the tests agree.

type AppRole = Database["public"]["Enums"]["app_role"];

export type NextStepKey = "approve" | "select" | "collect" | "more" | "send" | "vendor" | "po";
export type NextStep = { key: NextStepKey; label: string };

/** The steps done in the quotations: the drawer starts with them. */
const IN_QUOTATIONS: readonly NextStepKey[] = ["select", "collect", "more", "send", "vendor"];
export const isQuotationStep = (step: NextStep | null): boolean => step !== null && IN_QUOTATIONS.includes(step.key);

export type StepInput = {
  status: RequisitionStatus;
  urgent: boolean;
  requesterId: string | null;
  myApprovalId: string | null;
  myStage: ApprovalStage | null;
  /** Quotations received (not withdrawn). */
  liveQuotes: number;
  /** The HOD asked for more, and nothing has come since. */
  askedMore: boolean;
  /** A purchase order going ahead (not cancelled). */
  hasPo: boolean;
};

type Who = { me: string; roles: readonly AppRole[]; minQuotes: number };

export function nextStep(r: StepInput, who: Who): NextStep | null {
  if (r.myApprovalId) {
    if (r.myStage === "selection") return { key: "select", label: "Select a quotation" };
    return { key: "approve", label: r.myStage === "need" ? "Approve the need" : r.myStage === "spend" ? "Approve the purchase" : "Approve" };
  }
  if (!hasRoleWork(r, who)) return null;
  if (r.status === "approved") return { key: "po", label: "Generate the purchase order" };
  if (r.urgent) return { key: "vendor", label: "Select the vendor" };
  if (r.askedMore) return { key: "more", label: `Get more quotations (${r.liveQuotes} so far)` };
  if (r.liveQuotes < who.minQuotes) return { key: "collect", label: `Collect quotations (${r.liveQuotes} of ${who.minQuotes})` };
  return { key: "send", label: "Send to the HOD" };
}

/** Work a role brings, not an approval. The Manager may collect quotations
 *  too, but they are the Executive's work; on their own urgent request
 *  another Manager selects the vendor. */
export function hasRoleWork(r: Pick<StepInput, "status" | "urgent" | "requesterId" | "hasPo">, who: Pick<Who, "me" | "roles">): boolean {
  const pm = who.roles.includes("procurement_manager");
  if (r.status === "approved") return pm && !r.hasPo;
  if (r.status !== "need_approved") return false;
  return r.urgent ? pm && r.requesterId !== who.me : who.roles.includes("procurement_executive");
}

/** The HOD's latest word at the selection, this round, was "more quotations",
 *  and none has been added or changed since. */
export function askedForMore(
  round: number,
  decisions: readonly { stage: string; status: string; round: number; decided_at: string | null }[],
  quotes: readonly { status: string; updated_at: string }[],
): boolean {
  const last = decisions
    .flatMap((d) => (d.stage === "selection" && d.round === round && d.decided_at ? [{ status: d.status, at: Date.parse(d.decided_at) }] : []))
    .sort((a, b) => b.at - a.at)[0];
  if (!last || last.status !== "sent_back") return false;
  return !quotes.some((q) => q.status === "received" && Date.parse(q.updated_at) > last.at);
}
