import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireProcurementDesk } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { loadInvoice, loadInvoiceFormPo, loadInvoices, type InvoiceRow } from "@/lib/invoices-server";
import { currencySymbol, formatAmount } from "@/lib/money";
import { INVOICE_STATUS_LABEL, type InvoiceStatus } from "@/lib/procurement";
import { applyTableParams, formatCount, pageContaining, parseTableParams, type TableDefaults } from "@/lib/table-params";
import { InvoiceView, type InvoiceTab } from "./invoice-view";

export const metadata: Metadata = { title: "Invoices" };

const INVOICE_TABLE: TableDefaults = { sortable: ["code", "vendor", "date", "total", "status"], sort: "date", dir: "desc" };

// Which invoices each view shows.
const IN_VIEW: Record<Exclude<InvoiceTab, "all">, readonly InvoiceStatus[]> = {
  check: ["received", "mismatch", "verified"],
  accounts: ["forwarded"],
  paid: ["paid"],
};

const searchText = (r: InvoiceRow) => [r.code, r.vendorName, r.vendorInvoiceNo, r.poCode, INVOICE_STATUS_LABEL[r.status]].join(" ");
const sortValue = (r: InvoiceRow, c: string) =>
  c === "code" ? r.code : c === "vendor" ? r.vendorName : c === "date" ? r.invoiceDate : c === "total" ? r.total : c === "status" ? INVOICE_STATUS_LABEL[r.status] : null;

// Vendor invoices (06 §B 5.10): recorded against a purchase order, matched
// with the order and what was received, sent to Accounts, then paid.
export default async function InvoicesPage({ searchParams }: PageProps<"/admin/procurement/invoices">) {
  const { ctx, supabase } = await requireProcurementDesk();
  const query = await searchParams;
  const canRecord = ctx.roles.includes("procurement_executive") || ctx.roles.includes("procurement_manager");
  const isAccounts = ctx.roles.includes("accounts");
  const [all, org] = await Promise.all([
    loadInvoices(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);

  // Accounts start on what is waiting for them; the procurement desk on what is to check.
  const asked = typeof query.view === "string" ? query.view : "";
  const view: InvoiceTab = asked === "check" || asked === "accounts" || asked === "paid" || asked === "all" ? asked : isAccounts && !canRecord ? "accounts" : "check";
  const filtered = view === "all" ? all : all.filter((r) => IN_VIEW[view].includes(r.status));
  const fns = { searchText, sortValue };
  let params = parseTableParams(query, INVOICE_TABLE);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const [open, newFor] = await Promise.all([
    wanted ? loadInvoice(supabase, ctx.brand.id, wanted) : null,
    canRecord && typeof query.new === "string" && isId(query.new) ? loadInvoiceFormPo(supabase, ctx.brand.id, query.new) : null,
  ]);
  const count = (v: Exclude<InvoiceTab, "all">) => all.filter((r) => IN_VIEW[v].includes(r.status)).length;
  const due = all.filter((r) => r.status === "forwarded").reduce((s, r) => s + r.total - r.paid, 0);
  const currency = currencySymbol(org.data?.currency ?? "INR");

  return (
    <PageBody>
      <PageHeader
        title="Invoices"
        description={`${formatCount(count("check"))} to check · ${formatCount(count("accounts"))} with Accounts${due > 0 ? ` (${currency} ${formatAmount(due)} due)` : ""}. Record one from its purchase order.`}
      />
      <InvoiceView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={{ check: count("check"), accounts: count("accounts"), paid: count("paid"), all: all.length }}
        open={open}
        newFor={newFor}
        currency={currency}
        timeZone={ctx.timeZone}
        today={formatDate(todayIso(ctx.timeZone))}
        access={{ canRecord, isManager: ctx.roles.includes("procurement_manager"), isAccounts }}
      />
    </PageBody>
  );
}
