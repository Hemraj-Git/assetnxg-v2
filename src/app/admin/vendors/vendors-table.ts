import type { BankDetails } from "@/lib/bank-details";
import type { Evaluation } from "@/lib/payments-server";
import type { ContractKind, ContractState } from "@/lib/contracts";
import type { TableDefaults } from "@/lib/table-params";

export type VendorContract = {
  code: string;
  kind: ContractKind;
  startsOn: string;
  endsOn: string;
  assets: number;
  state: ContractState;
};

// Shapes and list rules for the Vendors page (server) and table (client).
// AMCs are contracts on assets (owner, 18-11-2026), not vendor fields.

export type VendorRow = {
  id: string;
  code: string;
  name: string;
  categoryIds: string[];
  /** Category names, sorted, for display and search. */
  supplies: string[];
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  altPhone: string | null;
  /** The bank details as lines, for showing. */
  bankDetails: string | null;
  /** The same, field by field, for editing. */
  bank: BankDetails | null;
  /** Newest first (owner, 01-12-2026). */
  evaluations: Evaluation[];
  /** Warranty and AMC contracts with this vendor, latest end first. */
  contracts: VendorContract[];
};

export const VENDORS_TABLE: TableDefaults = {
  sortable: ["code", "name", "supplies", "contact"],
  sort: "name",
  dir: "asc",
};

export function vendorSearchText(v: VendorRow): string {
  return [v.code, v.name, v.supplies.join(" "), v.contactPerson ?? "", v.phone ?? "", v.email ?? ""].join(" ");
}

export function vendorSortValue(v: VendorRow, column: string): string | number | null {
  switch (column) {
    case "code":
      return v.code;
    case "name":
      return v.name;
    case "supplies":
      return v.supplies[0] ?? null;
    case "contact":
      return v.contactPerson;
    default:
      return null;
  }
}
