"use server";

import { refresh } from "next/cache";
import { requireModule } from "@/lib/auth";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { parseSpecInputs } from "@/lib/assets";
import { storedAssetFields } from "@/lib/categories";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import type { Json } from "@/lib/supabase/database.types";
import { isRequestKind, itemProblem, parseAmount, type ItemDraft, type RequestKind, type UrgentBasis } from "@/lib/procurement";

// Requisitions and their approvals, from the desk and the phone. The
// database checks who may do what (only the requester edits, sends or
// withdraws; only the right person decides a step) and says why not.

export type RequisitionResult = { error: string | null; success: string | null; id?: string };

const fail = (error: string): RequisitionResult => ({ error, success: null });

export type RequisitionInput = {
  id: string | null;
  /** Goods (assets and consumables) or a service (owner, 28-11-2026). */
  kind: RequestKind;
  title: string;
  justification: string;
  /** DD-MM-YYYY, or blank. */
  neededBy: string;
  items: ItemDraft[];
  /** Urgent (FL10): why, and what happens if it isn't bought now. */
  urgent: boolean;
  urgentBasis: UrgentBasis | "";
  urgentImpact: string;
  /** Send it for approval straight after saving. */
  send: boolean;
};

/** Save a draft (or a sent-back one), and send it if asked. */
export async function saveRequisition(input: RequisitionInput): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (input.id !== null && !isId(input.id)) return fail(TRY_AGAIN);
  const title = String(input.title ?? "").trim();
  if (!title) return fail("Give it a short title.");
  if (title.length > 160) return fail("Keep the title under 160 characters.");
  const justification = String(input.justification ?? "").trim();
  if (justification.length > 2000) return fail("Keep the reason under 2,000 characters.");
  let neededBy: string | null = null;
  if (String(input.neededBy ?? "").trim()) {
    neededBy = parseDisplayDate(String(input.neededBy).trim());
    if (!neededBy) return fail("Enter the \"needed by\" date as DD-MM-YYYY.");
  }
  if (!isRequestKind(input.kind)) return fail("Choose goods or a service.");
  const items = (Array.isArray(input.items) ? input.items.slice(0, 51) : []).map((i) => ({
    ...i,
    itemType: input.kind === "service" ? ("service" as const) : i.itemType === "asset" ? ("asset" as const) : ("consumable" as const),
  }));
  if (items.length === 0) return fail("Add at least one item.");
  if (items.length > 50) return fail("Up to 50 items on one requisition.");
  for (const [i, item] of items.entries()) {
    const problem = itemProblem(item);
    if (problem) return fail(`Item ${i + 1}: ${problem}`);
  }
  const urgent = Boolean(input.urgent);
  const basis = input.urgentBasis === "critical_item" || input.urgentBasis === "dean_or_director" ? input.urgentBasis : null;
  const impact = String(input.urgentImpact ?? "").trim();
  if (urgent && !basis) return fail("Say why it is urgent: a critical item, or asked for by the Dean or Director.");
  if (urgent && !impact) return fail("Say what happens if it isn't bought now.");
  if (impact.length > 1000) return fail("Keep the impact under 1,000 characters.");

  const { data: id, error } = await supabase.rpc("save_requisition", {
    p_org: ctx.brand.id,
    p_id: input.id,
    p_kind: input.kind,
    p_title: title,
    p_justification: justification || null,
    p_needed_by: neededBy,
    p_items: items.map((i) => {
      const cost = parseAmount(i.estUnitCost);
      return {
        description: i.description.trim(),
        specs: i.specs.trim(),
        quantity: i.quantity.trim(),
        unit: i.unit.trim() || "nos",
        est_unit_cost: typeof cost === "number" ? String(cost) : "0",
        item_type: i.itemType,
        room_id: input.kind === "service" && i.roomId && isId(i.roomId) ? i.roomId : null,
      };
    }),
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  const flag = await supabase.rpc("set_requisition_urgency", {
    p_org: ctx.brand.id,
    p_id: id,
    p_urgent: urgent,
    p_basis: urgent ? basis : null,
    p_impact: urgent ? impact : null,
  });
  if (flag.error) return { error: `Saved, but: ${plainDbError(flag.error, TRY_AGAIN)}`, success: null, id };
  if (input.send) {
    const sent = await supabase.rpc("submit_requisition", { p_org: ctx.brand.id, p_id: id });
    if (sent.error) return { error: `Saved, but not sent: ${plainDbError(sent.error, TRY_AGAIN)}`, success: null, id };
    refresh();
    return {
      error: null,
      success: sent.data === "need_approved" ? "Sent. No approval was needed, so it is with procurement." : "Sent for approval. You'll be told at each step.",
      id,
    };
  }
  refresh();
  return { error: null, success: "Draft saved. Send it when it is ready.", id };
}

/** Send a saved draft for approval. */
export async function submitRequisition(id: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase.rpc("submit_requisition", { p_org: ctx.brand.id, p_id: id });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: data === "need_approved" ? "Sent. No approval was needed, so it is with procurement." : "Sent for approval.", id };
}

/** Withdraw it (the requester). */
export async function withdrawRequisition(id: string, reason: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(id)) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (why.length > 300) return fail("Keep the reason under 300 characters.");
  const { error } = await supabase.rpc("cancel_requisition", { p_org: ctx.brand.id, p_id: id, p_reason: why || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Withdrawn.", id };
}

export type Decision = "approve" | "send_back" | "reject";

/** Approve, send back or reject the step waiting for me. */
export async function decideApproval(approvalId: string, decision: Decision, remarks: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(approvalId) || !["approve", "send_back", "reject"].includes(decision)) return fail(TRY_AGAIN);
  const note = String(remarks ?? "").trim();
  if (decision !== "approve" && !note) return fail("Say why, so they know what to change.");
  if (note.length > 1000) return fail("Keep the remarks under 1,000 characters.");
  const { data, error } = await supabase.rpc("decide_approval", { p_org: ctx.brand.id, p_approval: approvalId, p_decision: decision, p_remarks: note || null });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  const done =
    decision === "send_back"
      ? "Sent back with your note."
      : decision === "reject"
        ? "Rejected. The requester has been told why."
        : data === "need_approved"
          ? "Approved. It now goes to procurement."
          : data === "approved"
            ? "Approved. Every approval is in: the purchase order comes next."
            : "Approved. It moves to the next step.";
  return { error: null, success: done };
}

/** One item the HOD changed: only what changed is sent. */
export type ItemChange = { id: string; quantity?: string; description?: string; specs?: string };

/** The HOD changes items (quantity, description, specification) and approves
 *  the need in one step, with a reason (owner, 10-12-2026). */
export async function amendNeedAndApprove(approvalId: string, changes: ItemChange[], reason: string): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(approvalId) || !Array.isArray(changes) || changes.length === 0 || changes.length > 50 || changes.some((c) => !isId(c.id))) return fail(TRY_AGAIN);
  const why = String(reason ?? "").trim();
  if (!why) return fail("Say why you changed the items.");
  if (why.length > 1000) return fail("Keep the reason under 1,000 characters.");
  const items = changes.map((c) => ({
    id: c.id,
    ...(c.quantity !== undefined ? { quantity: String(c.quantity).trim() } : {}),
    ...(c.description !== undefined ? { description: String(c.description) } : {}),
    ...(c.specs !== undefined ? { specs: String(c.specs) } : {}),
  }));
  const { error } = await supabase.rpc("amend_need_and_approve", { p_org: ctx.brand.id, p_approval: approvalId, p_items: items as unknown as Json, p_reason: why });
  if (error) {
    // Before the owner runs the 10-12-2026 migration.
    if (/amend_need_and_approve/.test(error.message)) return fail("Changing items isn't switched on yet. Approve it as it is, or send it back.");
    return fail(plainDbError(error, TRY_AGAIN));
  }
  refresh();
  return { error: null, success: "Changed and approved. The requester has been told." };
}

export type RegisterAssetInput = {
  roomId: string;
  /** The asset's name; blank keeps the inventory item's. */
  name: string;
  serialNo: string;
  /** DD-MM-YYYY, or blank for today. */
  installedOn: string;
  /** The sub-category's extra fields as typed (dates DD-MM-YYYY), by key. */
  spec: Record<string, string>;
};

/** The requester registers an asset issued to them (owner, 28-11-2026):
 *  where it is, its serial number and its details. It becomes an asset. */
export async function registerIssuedAsset(unitId: string, input: RegisterAssetInput): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(unitId)) return fail(TRY_AGAIN);
  if (!isId(input.roomId)) return fail("Choose the room or area where it is.");
  const name = String(input.name ?? "").trim();
  if (name.length > 120) return fail("Keep the name under 120 characters.");
  const serial = String(input.serialNo ?? "").trim();
  if (serial.length > 80) return fail("Keep the serial number under 80 characters.");
  let installed: string | null = null;
  if (String(input.installedOn ?? "").trim()) {
    installed = parseDisplayDate(String(input.installedOn).trim());
    if (!installed) return fail("Enter the installation date as DD-MM-YYYY.");
  }
  // The extra fields come from the item's sub-category, read here, not trusted from the page.
  const { data: unit } = await supabase.from("issued_units").select("spare_id").eq("id", unitId).maybeSingle();
  if (!unit) return fail("That asset isn't waiting to be registered. Refresh the page.");
  const { data: spare } = await supabase.from("spares").select("sub_category_id").eq("id", unit.spare_id).maybeSingle();
  const { data: sub } = spare
    ? await supabase.from("sub_categories").select("asset_fields").eq("id", spare.sub_category_id).maybeSingle()
    : { data: null };
  const spec = input.spec ?? {};
  // Only what was typed is sent; values the item already has are kept by the database.
  const typed = storedAssetFields(sub?.asset_fields).filter((f) => String(spec[f.key] ?? "").trim() !== "");
  const parsed = parseSpecInputs(typed, (key) => String(spec[key] ?? ""));
  if (!parsed.ok) return fail(parsed.error);
  const { data, error } = await supabase.rpc("register_issued_asset", {
    p_org: ctx.brand.id,
    p_unit: unitId,
    p_room: input.roomId,
    p_name: name || null,
    p_serial_no: serial || null,
    p_installed_on: installed,
    p_spec_values: parsed.values as unknown as Json,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: `Registered as ${data}. It is now on the asset list, in its room.` };
}

/** The requester checks a finished service (owner, 28-11-2026): done (with
 *  an optional 1-5 rating) or not satisfactory (with what is wrong). */
export async function answerServiceCheck(
  checkId: string,
  decision: "done" | "not_satisfactory",
  remarks: string,
  rating: number | null,
): Promise<RequisitionResult> {
  const { ctx, supabase } = await requireModule("procurement");
  if (!isId(checkId) || (decision !== "done" && decision !== "not_satisfactory")) return fail(TRY_AGAIN);
  const note = String(remarks ?? "").trim();
  if (decision === "not_satisfactory" && !note) return fail("Say what is wrong, so the vendor can fix it.");
  if (note.length > 1000) return fail("Keep it under 1,000 characters.");
  const stars = rating === null || rating === undefined ? null : Math.round(Number(rating));
  if (stars !== null && !(stars >= 1 && stars <= 5)) return fail("Rate it from 1 to 5.");
  const { error } = await supabase.rpc("answer_service_check", {
    p_org: ctx.brand.id,
    p_check: checkId,
    p_decision: decision,
    p_remarks: note || null,
    p_rating: decision === "done" ? stars : null,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return {
    error: null,
    success: decision === "done" ? "Thank you. The Procurement Executive will close it." : "Sent back to the Procurement Executive to get it fixed.",
  };
}
