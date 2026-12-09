// A vendor's bank details as separate fields (owner, 10-12-2026), not one
// free-text box. Kept apart from the vendor; only Admins and the payment
// roles read them. The text from before stays as an "earlier note" until it
// is cleared.

export const ACCOUNT_TYPES = ["savings", "current", "overdraft", "cash_credit"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  savings: "Savings",
  current: "Current",
  overdraft: "Overdraft",
  cash_credit: "Cash credit",
};

export type BankDetails = {
  accountName: string | null;
  bankName: string | null;
  branch: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  accountType: AccountType | null;
  upiId: string | null;
  /** The free text from before the fields existed. */
  note: string | null;
};

export const NO_BANK: BankDetails = { accountName: null, bankName: null, branch: null, accountNumber: null, ifsc: null, accountType: null, upiId: null, note: null };

/** Field names in the vendor form. */
export const BANK_FIELDS = {
  accountName: "bank_account_name",
  bankName: "bank_name",
  branch: "bank_branch",
  accountNumber: "bank_account_number",
  ifsc: "bank_ifsc",
  accountType: "bank_account_type",
  upiId: "bank_upi",
  note: "bank_note",
} as const satisfies Record<keyof BankDetails, string>;

export const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const ACCOUNT_NUMBER = /^\d{6,20}$/;
export const UPI_ID = /^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$/;

const clean = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t ? t : null;
};

/** Read and check what was typed. Field name → problem; empty everywhere
 *  means "no bank details". */
export function readBank(raw: Record<keyof BankDetails, string>): { value: BankDetails | null } | { field: keyof BankDetails; error: string } {
  const value: BankDetails = {
    accountName: clean(raw.accountName),
    bankName: clean(raw.bankName),
    branch: clean(raw.branch),
    accountNumber: clean(raw.accountNumber)?.replace(/[\s-]/g, "") ?? null,
    ifsc: clean(raw.ifsc)?.toUpperCase().replace(/\s/g, "") ?? null,
    accountType: (clean(raw.accountType) as AccountType | null) ?? null,
    upiId: clean(raw.upiId),
    note: clean(raw.note),
  };
  for (const [k, max] of [["accountName", 120], ["bankName", 120], ["branch", 120], ["note", 500]] as const) {
    if ((value[k]?.length ?? 0) > max) return { field: k, error: `Keep it under ${max} characters.` };
  }
  if (value.accountType && !ACCOUNT_TYPES.includes(value.accountType)) return { field: "accountType", error: "Choose the account type from the list." };
  if (value.accountNumber && !ACCOUNT_NUMBER.test(value.accountNumber)) return { field: "accountNumber", error: "An account number is 6 to 20 digits." };
  if (value.ifsc && !IFSC.test(value.ifsc)) return { field: "ifsc", error: "An IFSC is 11 characters: 4 letters, 0, then 6 letters or digits (e.g. SBIN0001234)." };
  if (value.upiId && !UPI_ID.test(value.upiId)) return { field: "upiId", error: "A UPI ID looks like name@bank." };
  // An account needs its number, IFSC and the name it's in.
  const account = value.accountName || value.bankName || value.branch || value.accountNumber || value.ifsc || value.accountType;
  if (account) {
    if (!value.accountName) return { field: "accountName", error: "Enter the name the account is in." };
    if (!value.accountNumber) return { field: "accountNumber", error: "Enter the account number." };
    if (!value.ifsc) return { field: "ifsc", error: "Enter the IFSC." };
  }
  const any = Object.values(value).some((v) => v !== null);
  return { value: any ? value : null };
}

/** The details as lines for a screen, the PO PDF or the payment dialog;
 *  null when there are none. */
export function bankText(b: BankDetails | null, separator = "\n"): string | null {
  if (!b) return null;
  const lines = [
    b.accountName && `Account name: ${b.accountName}`,
    (b.bankName || b.branch) && `Bank: ${[b.bankName, b.branch].filter(Boolean).join(", ")}`,
    b.accountNumber && `Account no.: ${b.accountNumber}${b.accountType ? ` (${ACCOUNT_TYPE_LABEL[b.accountType]})` : ""}`,
    b.ifsc && `IFSC: ${b.ifsc}`,
    b.upiId && `UPI: ${b.upiId}`,
    b.note && (b.accountNumber || b.upiId ? `Note: ${b.note}` : b.note),
  ].filter((x): x is string => Boolean(x));
  return lines.length ? lines.join(separator) : null;
}

/** A row of vendor_bank_details as the app's shape. */
export function bankFromRow(
  row: {
    account_name: string | null;
    bank_name: string | null;
    branch: string | null;
    account_number: string | null;
    ifsc: string | null;
    account_type: string | null;
    upi_id: string | null;
    details: string | null;
  } | null,
): BankDetails | null {
  if (!row) return null;
  return {
    accountName: row.account_name,
    bankName: row.bank_name,
    branch: row.branch,
    accountNumber: row.account_number,
    ifsc: row.ifsc,
    accountType: (ACCOUNT_TYPES as readonly string[]).includes(row.account_type ?? "") ? (row.account_type as AccountType) : null,
    upiId: row.upi_id,
    note: row.details,
  };
}

/** The columns to read for bankFromRow. */
export const BANK_COLUMNS = "account_name, bank_name, branch, account_number, ifsc, account_type, upi_id, details";
