"use server";

import { refresh } from "next/cache";
import { requireRequisitionsDesk } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import type { CheckHeading, TermSection } from "@/lib/procurement";

// PO terms (owner, 28-11-2026): the client's templates for delivery terms,
// payment terms and terms and conditions, the checklist of what a vendor
// must provide, and the client's details on the PO. The Procurement Manager
// or an Admin changes them; the database's policies check that again.

export type TermsResult = { error: string | null; success: string | null };
const fail = (error: string): TermsResult => ({ error, success: null });

async function editor() {
  const member = await requireRequisitionsDesk();
  const canEdit = member.ctx.roles.includes("admin") || member.ctx.roles.includes("procurement_manager");
  return { ...member, canEdit };
}

export async function saveTermTemplate(input: {
  id: string | null;
  section: TermSection;
  name: string;
  body: string;
  isDefault: boolean;
  active: boolean;
}): Promise<TermsResult> {
  const { ctx, supabase, canEdit } = await editor();
  if (!canEdit) return fail("Only the Procurement Manager or an Admin changes the PO terms.");
  if ((input.id !== null && !isId(input.id)) || !["terms", "delivery", "payment"].includes(input.section)) return fail(TRY_AGAIN);
  const name = String(input.name ?? "").trim();
  const body = String(input.body ?? "").trim();
  if (!name || name.length > 80) return fail("Give it a short name (up to 80 characters).");
  if (!body || body.length > 4000) return fail("Write the text (up to 4,000 characters).");
  const isDefault = Boolean(input.isDefault) && Boolean(input.active);
  // One default per section: the old one stops being the default first.
  if (isDefault) {
    let clear = supabase.from("po_term_templates").update({ is_default: false }).eq("organization_id", ctx.brand.id).eq("section", input.section).eq("is_default", true);
    if (input.id) clear = clear.neq("id", input.id);
    const { error } = await clear;
    if (error) return fail(plainDbError(error, TRY_AGAIN));
  }
  const row = { name, body, is_default: isDefault, active: Boolean(input.active) };
  const { error } = input.id
    ? await supabase.from("po_term_templates").update(row).eq("id", input.id).eq("organization_id", ctx.brand.id)
    : await supabase.from("po_term_templates").insert({ ...row, organization_id: ctx.brand.id, section: input.section });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: input.id ? "Template saved." : "Template added." };
}

export async function saveChecklistItem(input: {
  id: string | null;
  kind: "goods" | "service";
  heading: CheckHeading;
  label: string;
  defaultOn: boolean;
  active: boolean;
  position: number;
}): Promise<TermsResult> {
  const { ctx, supabase, canEdit } = await editor();
  if (!canEdit) return fail("Only the Procurement Manager or an Admin changes the PO checklists.");
  if ((input.id !== null && !isId(input.id)) || !["goods", "service"].includes(input.kind) || !["delivery", "invoice", "service"].includes(input.heading)) {
    return fail(TRY_AGAIN);
  }
  const label = String(input.label ?? "").trim();
  if (!label || label.length > 120) return fail("Write the item (up to 120 characters).");
  const row = { label, default_on: Boolean(input.defaultOn), active: Boolean(input.active), position: Math.max(0, Math.round(Number(input.position) || 0)) };
  const { error } = input.id
    ? await supabase.from("po_checklist_items").update(row).eq("id", input.id).eq("organization_id", ctx.brand.id)
    : await supabase.from("po_checklist_items").insert({ ...row, organization_id: ctx.brand.id, kind: input.kind, heading: input.heading });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: input.id ? "Item saved." : "Item added." };
}

/** The client's details printed on the PO (Admins: procurement settings). */
export async function savePoDetails(input: { orgAddress: string; invoiceTo: string; gstNo: string; deliveryPhone: string }): Promise<TermsResult> {
  const { ctx, supabase } = await editor();
  if (!ctx.roles.includes("admin")) return fail("An Admin changes the organisation's details.");
  const clean = (v: string, max: number) => String(v ?? "").trim().slice(0, max) || null;
  const gst = clean(input.gstNo, 15)?.toUpperCase() ?? null;
  if (gst && !/^[0-9A-Z]{15}$/.test(gst)) return fail("A GST number is 15 letters and digits.");
  const phone = clean(input.deliveryPhone, 20);
  if (phone && !/^[+0-9 ()-]{3,20}$/.test(phone)) return fail("Enter the phone number with digits, spaces and + ( ) - only.");
  const { error } = await supabase
    .from("procurement_settings")
    .update({ org_address: clean(input.orgAddress, 500), invoice_to_address: clean(input.invoiceTo, 500), gst_no: gst, delivery_phone: phone })
    .eq("organization_id", ctx.brand.id);
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return { error: null, success: "Saved. New purchase orders show these." };
}
