"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { readBank } from "@/lib/bank-details";
import { plainDbError } from "@/lib/db-errors";
import { firstIssue } from "@/lib/schemas/common";
import { blankBank, vendorSchema, type BankTyped, type VendorValues } from "@/lib/schemas/vendor";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";

// Vendors (Admins only). The database numbers them (VND-), tidies the
// details, checks the categories are this client's, and logs every change.
// AMCs are contracts on assets (owner, 18-11-2026), recorded with Assets.

export type { ActionState };

const GONE = "This vendor was changed or removed meanwhile. Refresh the page.";

/** Add (id = null) or edit a vendor. */
export async function saveVendor(id: string | null, input: VendorValues): Promise<ActionState & { vendor?: { id: string; code: string; name: string } }> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  // The same rules as the dialog (src/lib/schemas/vendor.ts).
  const parsed = vendorSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(`${issue?.path[0] === "bank" ? "Bank details: " : ""}${firstIssue(parsed.error)}`);
  }
  const v = parsed.data;
  const vendorName = v.name.trim();

  const categoryIds = v.categoryIds;
  if (!categoryIds.every(isId)) return fail("Choose categories from the list.");

  const values = {
    name: vendorName,
    category_ids: categoryIds,
    contact_person: v.contactPerson.trim() || null,
    phone: v.phone.trim() || null,
    email: v.email.trim().toLowerCase() || null,
    address: v.address.trim() || null,
    gstin: v.gstin.toUpperCase().replace(/s/g, "") || null,
    alt_phone: v.altPhone.trim() || null,
  };
  // Bank details: kept apart from the vendor, read only by the payment roles
  // and Admins (owner, 01-12-2026), as separate fields (10-12-2026). The
  // asset wizard's short form has none and leaves them alone.
  const hasBank = v.bank !== undefined;
  const bankRead = hasBank ? readBank({ ...blankBank, ...v.bank } as BankTyped) : { value: null };
  if ("error" in bankRead) return fail(`Bank details: ${bankRead.error}`);
  const bank = bankRead.value;
  const saveBank = async (vendorId: string) => {
    const { error } = await supabase.rpc("set_vendor_bank_account", {
      p_org: ctx.brand.id,
      p_vendor: vendorId,
      p_account_name: bank?.accountName ?? null,
      p_bank_name: bank?.bankName ?? null,
      p_branch: bank?.branch ?? null,
      p_account_number: bank?.accountNumber ?? null,
      p_ifsc: bank?.ifsc ?? null,
      p_account_type: bank?.accountType ?? null,
      p_upi_id: bank?.upiId ?? null,
      p_note: bank?.note ?? null,
    });
    return error ? fail(`The vendor is saved, but not the bank details: ${plainDbError(error, TRY_AGAIN)}`) : null;
  };
  const duplicate = `There is already a vendor called “${vendorName}”.`;

  if (id === null) {
    const { data, error } = await supabase
      .from("vendors")
      .insert({ ...values, organization_id: ctx.brand.id })
      .select("id, code")
      .single();
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    const bankFailed = bank ? await saveBank(data.id) : null;
    refresh();
    if (bankFailed) return { ...bankFailed, vendor: { id: data.id, code: data.code, name: vendorName } };
    // The new vendor, so a form that added it (the asset wizard) can select it.
    return { ...ok(`${vendorName} added as ${data.code}.`), vendor: { id: data.id, code: data.code, name: vendorName } };
  }
  const { data, error } = await supabase
    .from("vendors")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail(GONE);
  const bankFailed = hasBank ? await saveBank(id) : null;
  refresh();
  return bankFailed ?? ok("Saved.");
}

export async function deleteVendor(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);

  const { data, error } = await supabase
    .from("vendors")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  refresh();
  return ok("Vendor deleted.");
}
