"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { BANK_FIELDS, readBank, type BankDetails } from "@/lib/bank-details";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, text, type ActionState } from "@/lib/form-actions";

// Vendors (Admins only). The database numbers them (VND-), tidies the
// details, checks the categories are this client's, and logs every change.
// AMCs are contracts on assets (owner, 18-11-2026), recorded with Assets.

export type { ActionState };

const GONE = "This vendor was changed or removed meanwhile. Refresh the page.";

const schema = z.object({
  name: z.string().min(1, "Enter the vendor's name.").max(120, "Keep the name under 120 characters."),
  contact_person: z.string().max(120, "Keep the contact name under 120 characters."),
  phone: z
    .string()
    .max(20, "Keep the phone number under 20 characters.")
    .regex(/^([+0-9 ()-]{3,20})?$/, "Use digits, spaces and + ( ) - in the phone number."),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]),
  address: z.string().max(300, "Keep the address under 300 characters."),
  // For the purchase order (the SoMS PO, owner 28-11-2026).
  gstin: z.string().regex(/^([0-9A-Z]{15})?$/, "A GSTIN is 15 letters and digits."),
  alt_phone: z
    .string()
    .max(20, "Keep the phone number under 20 characters.")
    .regex(/^([+0-9 ()-]{3,20})?$/, "Use digits, spaces and + ( ) - in the phone number."),
});

/** Add (id = null) or edit a vendor. */
export async function saveVendor(
  id: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState & { vendor?: { id: string; code: string; name: string } }> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  const parsed = schema.safeParse({
    name: text(formData, "name"),
    contact_person: text(formData, "contact_person"),
    phone: text(formData, "phone"),
    email: text(formData, "email").toLowerCase(),
    address: text(formData, "address"),
    gstin: text(formData, "gstin").toUpperCase().replace(/\s/g, ""),
    alt_phone: text(formData, "alt_phone"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const categoryIds = formData.getAll("category_ids").filter((v): v is string => typeof v === "string");
  if (!categoryIds.every(isId)) return fail("Choose categories from the list.");

  const values = {
    name: parsed.data.name,
    category_ids: categoryIds,
    contact_person: parsed.data.contact_person || null,
    phone: parsed.data.phone || null,
    email: parsed.data.email || null,
    address: parsed.data.address || null,
    gstin: parsed.data.gstin || null,
    alt_phone: parsed.data.alt_phone || null,
  };
  // Bank details: kept apart from the vendor, read only by the payment roles
  // and Admins (owner, 01-12-2026), as separate fields (10-12-2026). The
  // asset wizard's short form has none and leaves them alone.
  const hasBank = formData.has(BANK_FIELDS.accountNumber);
  const bankRead = hasBank
    ? readBank(Object.fromEntries(Object.entries(BANK_FIELDS).map(([k, name]) => [k, text(formData, name)])) as Record<keyof BankDetails, string>)
    : { value: null };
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
  const duplicate = `There is already a vendor called “${parsed.data.name}”.`;

  if (id === null) {
    const { data, error } = await supabase
      .from("vendors")
      .insert({ ...values, organization_id: ctx.brand.id })
      .select("id, code")
      .single();
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    const bankFailed = bank ? await saveBank(data.id) : null;
    refresh();
    if (bankFailed) return { ...bankFailed, vendor: { id: data.id, code: data.code, name: parsed.data.name } };
    // The new vendor, so a form that added it (the asset wizard) can select it.
    return { ...ok(`${parsed.data.name} added as ${data.code}.`), vendor: { id: data.id, code: data.code, name: parsed.data.name } };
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
