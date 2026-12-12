"use client";

import { useMoney } from "@/components/org-format";
import { queryOptions } from "@tanstack/react-query";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { PAYMENT_STATUS_LABEL, inPaymentView, parsePaymentView, type PaymentView } from "@/lib/payments";
import type { PaymentRow } from "@/lib/payments-server";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import { applyTableParams, formatCount, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import type { PaymentList } from "./list-server";
import { PAYMENTS_TABLE } from "./payments-table";
import { PaymentsView } from "./payments-view";

const searchText = (p: PaymentRow) => [p.code, p.vendorName, p.poCode, p.title, p.partLabel, PAYMENT_STATUS_LABEL[p.status], p.currentStep ?? ""].join(" ");
const sortValue = (p: PaymentRow, c: string) =>
  c === "code" ? p.code : c === "vendor" ? p.vendorName : c === "amount" ? p.amount : c === "status" ? PAYMENT_STATUS_LABEL[p.status] : c === "asked" ? p.requestedAt : null;

const paymentsQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "payments"), queryFn: ({ signal }) => getJson<PaymentList>("/api/q/payments", signal) });

/** Payments (owner, 01-12-2026), kept in the browser (TanStack Query). */
export function PaymentsList({ orgId, timeZone, isPm, isAccounts, renderedAt }: { orgId: string; timeZone: string; isPm: boolean; isAccounts: boolean; renderedAt: number }) {
  const { amount } = useMoney();
  const { data, error, refetch } = useListData(paymentsQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { rows: all, due, currency, today } = data;
  // Each role starts on its own list.
  const start: PaymentView = isPm ? "to_request" : all.some((p) => p.myApprovalId) ? "waiting" : isAccounts ? "to_pay" : "all";
  const view: PaymentView = parsePaymentView(query.view) ?? start;
  const filtered = all.filter((p) => inPaymentView(p.status, view));
  const params = parseTableParams(query, PAYMENTS_TABLE);
  const result = applyTableParams(filtered, params, { searchText, sortValue });
  const toPay = all.filter((p) => inPaymentView(p.status, "to_pay"));
  const outstanding = toPay.reduce((n, p) => n + Math.round((p.amount - p.paid) * 100), 0) / 100;
  const count = (v: PaymentView) => all.filter((p) => inPaymentView(p.status, v)).length;

  return (
    <PageBody>
      <PageHeader title="Payments" description={toPay.length ? `${formatCount(toPay.length)} to pay · ${currency} ${amount(outstanding)}` : "Nothing is waiting to be paid"} />
      <PaymentsView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        start={start}
        counts={{ to_request: due.length + count("to_request"), waiting: count("waiting"), to_pay: toPay.length, paid: count("paid"), all: all.length }}
        due={due}
        currency={currency}
        timeZone={timeZone}
        today={today}
        isPm={isPm}
        inBrowser
      />
    </PageBody>
  );
}
