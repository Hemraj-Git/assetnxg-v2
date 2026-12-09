"use client";

import { useState } from "react";
import { SelectField, TextField } from "@/components/ui/field";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABEL, BANK_FIELDS, NO_BANK, readBank, type BankDetails } from "@/lib/bank-details";
import { inputClass } from "@/components/ui/field";
import { cn } from "cn";

type Typed = Record<keyof BankDetails, string>;

/** The vendor's bank details, field by field (owner, 10-12-2026), each
 *  checked as it's typed. The server checks them again. */
export function BankFields({ bank }: { bank: BankDetails | null }) {
  const start = bank ?? NO_BANK;
  const [typed, setTyped] = useState<Typed>(() => Object.fromEntries(Object.entries(start).map(([k, v]) => [k, v ?? ""])) as Typed);
  const [touched, setTouched] = useState<ReadonlySet<keyof BankDetails>>(new Set());
  const set = (k: keyof BankDetails, v: string) => {
    setTyped((t) => ({ ...t, [k]: v }));
    setTouched((s) => new Set(s).add(k));
  };
  const read = readBank(typed);
  const err = (k: keyof BankDetails) => ("error" in read && read.field === k && touched.has(k) ? read.error : undefined);
  const field = (k: keyof BankDetails) => ({
    name: BANK_FIELDS[k],
    value: typed[k],
    error: err(k),
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  });

  return (
    <fieldset className="flex flex-col gap-3 rounded-sm border border-border p-3">
      <legend className="px-1 text-[13px] leading-[18px] font-medium">
        Bank details <span className="text-xs font-normal text-text-3">(optional)</span>
      </legend>
      <p className="-mt-1 text-xs text-text-3">For paying the vendor. Only Admins and the people who handle payments see them.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Account name" maxLength={120} placeholder="As on the cheque or passbook" {...field("accountName")} />
        <SelectField
          label="Account type"
          optional
          {...field("accountType")}
          options={[{ value: "", label: "Not recorded" }, ...ACCOUNT_TYPES.map((t) => ({ value: t, label: ACCOUNT_TYPE_LABEL[t] }))]}
        />
        <TextField label="Account number" inputMode="numeric" maxLength={24} {...field("accountNumber")} />
        <TextField label="IFSC" maxLength={11} placeholder="e.g. SBIN0001234" {...field("ifsc")} />
        <TextField label="Bank name" optional maxLength={120} {...field("bankName")} />
        <TextField label="Branch" optional maxLength={120} {...field("branch")} />
        <TextField label="UPI ID" optional maxLength={320} placeholder="name@bank" {...field("upiId")} />
      </div>
      {(start.note || typed.note) && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={BANK_FIELDS.note} className="text-[13px] leading-[18px] font-medium">
            Earlier note <span className="text-xs font-normal text-text-3">(from before these fields; clear it once the fields above are filled)</span>
          </label>
          <textarea
            id={BANK_FIELDS.note}
            name={BANK_FIELDS.note}
            maxLength={500}
            rows={2}
            value={typed.note}
            onChange={(e) => set("note", e.target.value)}
            className={cn(inputClass, "h-auto py-2")}
          />
        </div>
      )}
      {!start.note && !typed.note && <input type="hidden" name={BANK_FIELDS.note} value="" />}
    </fieldset>
  );
}
