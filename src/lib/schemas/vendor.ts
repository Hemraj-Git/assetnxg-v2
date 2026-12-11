import { z } from "zod";
import { readBank, type BankDetails } from "@/lib/bank-details";
import { maxText, requiredText } from "./common";

// Vendors (Admins; also added from the asset wizard): the same rules in the
// dialog and in saveVendor; the database tidies and checks again.

const phone = z
  .string()
  .refine((v) => v.trim().length <= 20, "Keep the phone number under 20 characters.")
  .refine((v) => /^([+0-9 ()-]{3,20})?$/.test(v.trim()), "Use digits, spaces and + ( ) - in the phone number.");

/** The bank details as typed, field by field. */
export type BankTyped = Record<keyof BankDetails, string>;
export const blankBank: BankTyped = { accountName: "", bankName: "", branch: "", accountNumber: "", ifsc: "", accountType: "", upiId: "", note: "" };
export const bankTyped = (b: BankDetails | null): BankTyped =>
  b ? (Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v ?? ""])) as BankTyped) : { ...blankBank };

export const vendorSchema = z
  .object({
    name: requiredText("Enter the vendor's name.", 120),
    contactPerson: maxText(120, "Keep the contact name under 120 characters."),
    phone,
    email: z.string().refine((v) => !v.trim() || z.email().safeParse(v.trim().toLowerCase()).success, "Enter a valid email address."),
    address: maxText(300, "Keep the address under 300 characters."),
    // For the purchase order (the SoMS PO, owner 28-11-2026).
    gstin: z.string().refine((v) => /^([0-9A-Z]{15})?$/.test(v.toUpperCase().replace(/\s/g, "")), "A GSTIN is 15 letters and digits."),
    altPhone: phone,
    categoryIds: z.array(z.string()),
    /** Left out: the bank details are not changed. */
    bank: z.record(z.string(), z.string()).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.bank) return;
    const r = readBank({ ...blankBank, ...v.bank } as BankTyped);
    if ("error" in r) ctx.addIssue({ code: "custom", path: ["bank", r.field], message: r.error });
  });
export type VendorValues = z.infer<typeof vendorSchema>;
