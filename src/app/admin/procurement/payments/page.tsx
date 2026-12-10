import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireRequisitionsDesk } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { currencySymbol, formatAmount } from "@/lib/money";
import { PAYMENT_STATUS_LABEL, inPaymentView, parsePaymentView, type PaymentView } from "@/lib/payments";
import { loadPartsToRequest, loadPayment, loadPayments, type PaymentRow } from "@/lib/payments-server";
import { applyTableParams, formatCount, pageContaining, parseTableParams } from "@/lib/table-params";
import { PAYMENTS_TABLE } from "./payments-table";
import { PaymentsView } from "./payments-view";

export const metadata: Metadata = { title: "Payments" };

const searchText = (p: PaymentRow) => [p.code, p.vendorName, p.poCode, p.title, p.partLabel, PAYMENT_STATUS_LABEL[p.status], p.currentStep ?? ""].join(" ");
const sortValue = (p: PaymentRow, c: string) =>
  c === "code" ? p.code : c === "vendor" ? p.vendorName : c === "amount" ? p.amount : c === "status" ? PAYMENT_STATUS_LABEL[p.status] : c === "asked" ? p.requestedAt : null;

// Payments (owner, 01-12-2026): the Procurement Manager asks for a part of a
// purchase order once it is due, the Dean and the Director approve it ("Who
// approves what" → Payments), and Accounts pays and records it. Procurement
// roles and Admins; RLS decides which.
export default async function PaymentsPage({ searchParams }: PageProps<"/admin/procurement/payments">) {
  const { ctx, supabase, access } = await requireRequisitionsDesk();
  const query = await searchParams;
  const today = todayIso(ctx.timeZone);
  const isPm = ctx.roles.includes("procurement_manager");
  const isAccounts = ctx.roles.includes("accounts");
  const [all, due, org] = await Promise.all([
    loadPayments(supabase, ctx.brand.id),
    loadPartsToRequest(supabase, ctx.brand.id, today),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  // Each role starts on its own list.
  const start: PaymentView = isPm ? "to_request" : all.some((p) => p.myApprovalId) ? "waiting" : isAccounts ? "to_pay" : "all";
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  // Payments are shown and done on the purchase file (owner, 10-12-2026).
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  const target = wanted ? all.find((p) => p.id === wanted) : undefined;
  const asked = parsePaymentView(query.view);
  // A notice opens one payment: the list it is on comes with it.
  const view: PaymentView = asked ?? (target ? "all" : start);
  const filtered = all.filter((p) => inPaymentView(p.status, view));
  const fns = { searchText, sortValue };
  let params = parseTableParams(query, PAYMENTS_TABLE);
  const page = wanted ? pageContaining(filtered, params, fns, (p) => p.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const open = wanted ? await loadPayment(supabase, ctx.brand.id, wanted, ctx.user.id) : null;
  const currency = currencySymbol(org.data?.currency ?? "INR");
  const toPay = all.filter((p) => inPaymentView(p.status, "to_pay"));
  const outstanding = toPay.reduce((n, p) => n + Math.round((p.amount - p.paid) * 100), 0) / 100;
  const count = (v: PaymentView) => all.filter((p) => inPaymentView(p.status, v)).length;

  return (
    <PageBody>
      <PageHeader title="Payments" description={toPay.length ? `${formatCount(toPay.length)} to pay · ${currency} ${formatAmount(outstanding)}` : "Nothing is waiting to be paid"} />
      <PaymentsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        start={start}
        counts={{ to_request: due.length + count("to_request"), waiting: count("waiting"), to_pay: toPay.length, paid: count("paid"), all: all.length }}
        due={due}
        open={open}
        currency={currency}
        timeZone={ctx.timeZone}
        today={today}
        todayText={formatDate(today)}
        isPm={isPm}
        isAccounts={isAccounts}
        poDesk={access.procurement}
      />
    </PageBody>
  );
}
