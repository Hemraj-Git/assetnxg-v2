import type { TableDefaults } from "@/lib/table-params";

export const PAYMENTS_TABLE: TableDefaults = { sortable: ["code", "vendor", "amount", "status", "asked"], sort: "asked", dir: "desc" };
