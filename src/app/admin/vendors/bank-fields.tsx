"use client";

import { useFormContext, useWatch } from "react-hook-form";
import { FormSelect, FormText, FormTextarea } from "@/components/form/fields";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABEL } from "@/lib/bank-details";

/** The vendor's bank details, field by field (owner, 10-12-2026), inside the
 *  vendor's form (values under "bank"); each is checked as it's typed
 *  (src/lib/schemas/vendor.ts). The server checks them again. */
export function BankFields({ hadNote }: { hadNote: boolean }) {
  const { control } = useFormContext();
  const note = useWatch({ control, name: "bank.note" }) as string | undefined;

  return (
    <fieldset className="flex flex-col gap-3 rounded-sm border border-border p-3">
      <legend className="px-1 text-[13px] leading-[18px] font-medium">
        Bank details <span className="text-xs font-normal text-text-3">(optional)</span>
      </legend>
      <p className="-mt-1 text-xs text-text-3">For paying the vendor. Only Admins and the people who handle payments see them.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormText label="Account name" name="bank.accountName" maxLength={120} placeholder="As on the cheque or passbook" />
        <FormSelect
          label="Account type"
          name="bank.accountType"
          optional
          options={[{ value: "", label: "Not recorded" }, ...ACCOUNT_TYPES.map((t) => ({ value: t, label: ACCOUNT_TYPE_LABEL[t] }))]}
        />
        <FormText label="Account number" name="bank.accountNumber" inputMode="numeric" maxLength={24} />
        <FormText label="IFSC" name="bank.ifsc" maxLength={11} placeholder="e.g. SBIN0001234" />
        <FormText label="Bank name" name="bank.bankName" optional maxLength={120} />
        <FormText label="Branch" name="bank.branch" optional maxLength={120} />
        <FormText label="UPI ID" name="bank.upiId" optional maxLength={320} placeholder="name@bank" />
      </div>
      {(hadNote || note) && (
        <FormTextarea
          label="Earlier note"
          name="bank.note"
          maxLength={500}
          rows={2}
          help="From before these fields; clear it once the fields above are filled."
        />
      )}
    </fieldset>
  );
}
