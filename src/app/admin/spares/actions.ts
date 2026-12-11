"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { parseSpecInputs } from "@/lib/assets";
import { requireAdminModule, requireInventory } from "@/lib/auth";
import { storedAssetFields } from "@/lib/categories";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue, isoOf } from "@/lib/schemas/common";
import { deploySchema, spareSchema, stockSchema, type DeployValues, type SpareValues, type StockValues } from "@/lib/schemas/spare";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import { parseStockInput } from "@/lib/spares";

// Spares (Admins, Spares module). The database numbers them (INV-), checks
// the specifications against the sub-category, keeps the quantity (only
// stock movements change it, never below zero), deploys a spare as an asset
// in one step, and logs every change.

export type { ActionState };

const GONE = "This spare was changed or removed meanwhile. Refresh the page.";

/** Add (id = null) or edit a spare. Adding opens the new spare's page. */
export async function saveSpare(id: string | null, input: SpareValues): Promise<ActionState> {
  const { ctx, supabase } = await requireInventory();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);
  const subCategoryId = String(input?.subId ?? "");
  if (!isId(subCategoryId)) return fail("Choose a sub-category. It decides the specifications.");

  // The chosen sub-category's fields (read here, checked again by the database).
  const sub = await supabase
    .from("sub_categories")
    .select("asset_fields")
    .eq("id", subCategoryId)
    .eq("organization_id", ctx.brand.id)
    .maybeSingle();
  if (sub.error || !sub.data) return fail("Choose a sub-category from the list.");
  const fields = storedAssetFields(sub.data.asset_fields);

  // The same rules as the form (src/lib/schemas/spare.ts).
  const parsed = spareSchema(fields).safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const idOrNull = (x: string) => (x ? (isId(x) ? x : undefined) : null);
  const roomId = idOrNull(v.roomId);
  const vendorId = idOrNull(v.vendorId);
  if (roomId === undefined || vendorId === undefined) return fail("Choose from the lists.");
  const num = (x: string) => (x.trim() ? Number(x.replace(/,/g, "").trim()) : null);
  const specs = parseSpecInputs(fields, (key) => String(v.specs[key] ?? "").trim());
  if (!specs.ok) return fail(specs.error);
  const parsedData = {
    name: v.name.trim(),
    manufacturer: v.manufacturer.trim(),
    model: v.model.trim(),
    part_no: v.partNo.trim(),
    serial_no: v.serialNo.trim(),
    storage_note: v.storageNote.trim(),
    handling_note: v.handlingNote.trim(),
    notes: v.notes.trim(),
  };
  const parsedDates = { purchase: isoOf(v.purchaseDate), warranty: isoOf(v.warrantyTill) };
  const minStock = num(v.minStock);
  const unitCost = num(v.unitCost);

  const values = {
    name: parsedData.name,
    sub_category_id: subCategoryId,
    manufacturer: parsedData.manufacturer || null,
    model: parsedData.model || null,
    part_no: parsedData.part_no || null,
    serial_no: parsedData.serial_no || null,
    min_stock: minStock,
    unit_cost: unitCost,
    room_id: roomId,
    storage_note: parsedData.storage_note || null,
    handling_note: parsedData.handling_note || null,
    vendor_id: vendorId,
    purchase_date: parsedDates.purchase,
    warranty_till: parsedDates.warranty,
    spec_values: specs.values,
    notes: parsedData.notes || null,
  };

  if (id === null) {
    const quantity = num(v.quantity);
    const { data, error } = await supabase
      .from("spares")
      .insert({ ...values, quantity: quantity ?? 0, organization_id: ctx.brand.id })
      .select("code")
      .single();
    if (error) return fail(plainDbError(error, TRY_AGAIN));
    redirect(`/admin/spares/${data.code}?added=1`);
  }

  const { data, error } = await supabase
    .from("spares")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  redirect(`/admin/spares/${data[0].code}?saved=1`);
}

/** Received, taken out, or count corrected: one stock movement. */
export async function recordStock(spareId: string, values: StockValues): Promise<ActionState> {
  const { ctx, supabase } = await requireInventory();
  if (!isId(spareId)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/spare.ts).
  const parsed = stockSchema.safeParse(values);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const input = parseStockInput(parsed.data.action, parsed.data.quantity);
  if ("error" in input) return fail(input.error);
  const note = parsed.data.note.trim();

  const { data, error } = await supabase
    .from("stock_movements")
    .insert({
      organization_id: ctx.brand.id,
      spare_id: spareId,
      reason: input.reason,
      change: input.change,
      counted: input.counted,
      note: note || null,
    })
    .select("balance_after")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`Saved. Stock is now ${data.balance_after.toLocaleString("en-IN")}.`);
}

/** Deploy one unit as an asset; opens the new asset's page. */
export async function deploySpare(spareId: string, values: DeployValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("spares");
  if (!isId(spareId)) return fail(TRY_AGAIN);
  // The same rules as the dialog (src/lib/schemas/spare.ts).
  const parsed = deploySchema.safeParse(values);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const roomId = parsed.data.roomId;
  if (!isId(roomId)) return fail("Choose the room or area where the asset goes.");
  const name = parsed.data.name.trim();
  const serial = parsed.data.serialNo.trim();
  const installed = { value: isoOf(parsed.data.installationDate) };

  const { data, error } = await supabase.rpc("deploy_spare", {
    p_org: ctx.brand.id,
    p_spare: spareId,
    p_room: roomId,
    p_name: name,
    p_serial_no: serial || undefined,
    p_installation_date: installed.value ?? undefined,
  });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  redirect(`/admin/assets/${data}?added=1`);
}

/** Delete a spare added by mistake (no stock history yet). */
export async function deleteSpare(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireInventory();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("spares")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  redirect("/admin/spares?deleted=1");
}
