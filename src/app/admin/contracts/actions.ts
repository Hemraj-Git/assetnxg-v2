"use server";

import { refresh } from "next/cache";
import { requireAdmin, requireAdminModule } from "@/lib/auth";
import { parseReminderDays, reminderDaysText } from "@/lib/contracts";
import { parseDisplayDate } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue } from "@/lib/schemas/common";
import { contractSchema, type ContractValues, type ReminderDaysValues } from "@/lib/schemas/contract";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";

// Warranty and AMC contracts (Admins only). The database numbers them (CON-),
// checks the assets are this client's, refuses an asset in two overlapping
// contracts of the same group (naming both), keeps renewals linked, and logs
// every change.

export type { ActionState };

const GONE = "This contract was changed or removed meanwhile. Refresh the page.";

/** Add a contract, edit one (id), or renew one (renewsId). */
export async function saveContract(id: string | null, renewsId: string | null, input: ContractValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if ((id !== null && !isId(id)) || (renewsId !== null && !isId(renewsId))) return fail(TRY_AGAIN);

  // The same rules as the dialog (src/lib/schemas/contract.ts).
  const parsed = contractSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;
  const kind = v.kind;
  const vendorId = v.vendorId ? (isId(v.vendorId) ? v.vendorId : undefined) : null;
  if (vendorId === undefined) return fail("Choose a vendor from the list.");
  const startsOn = parseDisplayDate(v.startsOn.trim())!;
  const endsOn = parseDisplayDate(v.endsOn.trim())!;
  const details = { data: { contract_no: v.contractNo.trim(), coverage: v.coverage.trim() } };
  const cost = v.cost.trim() ? Number(v.cost.replace(/,/g, "").trim()) : null;
  const visits = v.visitsPerYear?.trim() ? Number(v.visitsPerYear.trim()) : null;

  const assetIds = [...new Set(v.assetIds)];
  if (!assetIds.every(isId)) return fail("Choose assets from the list.");

  const values = {
    kind,
    vendor_id: vendorId,
    contract_no: details.data.contract_no || null,
    starts_on: startsOn,
    ends_on: endsOn,
    cost,
    // The form no longer asks (owner, 10-12-2026); a saved number stays.
    ...(v.visitsPerYear !== undefined ? { visits_per_year: visits } : {}),
    coverage: details.data.coverage || null,
    asset_ids: assetIds,
  };

  if (id === null) {
    const { data, error } = await supabase
      .from("contracts")
      .insert({ ...values, renewed_from_id: renewsId, organization_id: ctx.brand.id })
      .select("code")
      .single();
    if (error) {
      if (error.code === "23505") return fail("That contract has already been renewed. Refresh the page.");
      return fail(plainDbError(error, TRY_AGAIN));
    }
    refresh();
    return ok(
      `${data.code} saved, covering ${assetIds.length} ${assetIds.length === 1 ? "asset" : "assets"}${renewsId ? " (a renewal)" : ""}.`,
    );
  }

  const { data, error } = await supabase
    .from("contracts")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(`${data[0].code} saved.`);
}

/** Mark that a contract won't be renewed (or undo it). */
export async function setNotRenewing(id: string, notRenewing: boolean): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("contracts")
    .update({ not_renewing: Boolean(notRenewing) })
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(notRenewing ? `${data[0].code} marked as not renewing.` : `${data[0].code} will show for renewal again.`);
}

export async function deleteContract(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("contracts")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok(`${data[0].code} deleted.`);
}

/** The days before the end when reminders go out (Warranty & AMC module). */
export async function saveReminderDays(input: ReminderDaysValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdminModule("warranty_amc");
  const parsed = parseReminderDays(String(input?.days ?? ""));
  if ("error" in parsed) return fail(parsed.error);
  const { data, error } = await supabase.rpc("set_contract_reminder_days", { p_org: ctx.brand.id, p_days: parsed.days });
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  refresh();
  return ok(`Reminders saved: ${reminderDaysText(data ?? parsed.days).toLowerCase()}.`);
}
