"use client";

import { useMoney } from "@/components/org-format";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Wallet } from "lucide-react";
import { replaceQuery } from "@/lib/use-url-query";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { NoticeToast } from "@/components/ui/notice-toast";
import { formatDate } from "@/lib/dates";
import { PAYMENT_VIEWS, leftToRequest, type PaymentView } from "@/lib/payments";
import type { PartToRequest, PaymentRow } from "@/lib/payments-server";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { PaymentChip, RequestPaymentDialog } from "../payment-parts";
import { BulkAsk } from "./bulk-ask";
import { PAYMENTS_TABLE } from "./payments-table";

type Notice = { error: string | null; success: string | null };

/** Payments (owner, 10-12-2026): the list; each row opens its purchase file,
 *  where payments are approved and recorded. "To request" asks for parts that
 *  are due, one or several at once. */
export function PaymentsView({
  rows,
  total,
  params,
  view,
  start: startView,
  counts,
  due,
  currency,
  timeZone,
  today,
  isPm,
  inBrowser = false,
}: {
  rows: PaymentRow[];
  total: number;
  params: TableParams;
  view: PaymentView;
  /** The list this person starts on (left out of the address). */
  start: PaymentView;
  counts: Record<PaymentView, number>;
  /** Parts due and not asked for in full. */
  due: PartToRequest[];
  currency: string;
  timeZone: string;
  today: string;
  isPm: boolean;
  /** Every payment is in the browser (TanStack Query). */
  inBrowser?: boolean;
}) {
  const { amount } = useMoney();
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [asking, setAsking] = useState<PartToRequest | null>(null);
  const [, start] = useTransition();
  const money = (n: number) => `${currency} ${amount(n)}`;

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (inBrowser) return replaceQuery(next);
    const qs = next.toString();
    start(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  };

  const columns: ColumnDef<PaymentRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "vendor",
      header: "Vendor",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{row.original.vendorName}</span>
          <span className="truncate text-small text-text-3">
            <span className="id">{row.original.poCode}</span> · {row.original.partLabel}
          </span>
        </span>
      ),
    },
    {
      id: "amount",
      header: `Amount (${currency})`,
      meta: { priority: 0, align: "end" },
      cell: ({ row }) => (
        <span className="tabular-nums">
          {amount(row.original.amount)}
          {row.original.paid > 0 && row.original.paid < row.original.amount && <span className="block text-xs text-text-3">{amount(row.original.paid)} paid</span>}
        </span>
      ),
    },
    {
      id: "step",
      header: "Now with",
      meta: { priority: 2 },
      cell: ({ row }) =>
        row.original.myApprovalId ? (
          <span className="font-medium text-primary-ink">You · {row.original.currentStep}</span>
        ) : (
          <span className="text-text-2">
            {row.original.currentStep ?? (row.original.status === "approved" || row.original.status === "part_paid" ? "Accounts" : row.original.status === "sent_back" ? "Procurement Manager" : "—")}
          </span>
        ),
    },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <PaymentChip status={row.original.status} /> },
    { id: "asked", header: "Asked for", meta: { priority: 3 }, cell: ({ row }) => <span className="tabular-nums text-text-2">{formatDate(row.original.requestedAt, timeZone)}</span> },
  ];

  return (
    <>
      <NoticeToast notice={notice} />
      <nav aria-label="Payment views" className="flex gap-1 overflow-x-auto border-b border-border">
        {PAYMENT_VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-current={view === v.key ? "page" : undefined}
            onClick={() => go({ view: v.key === startView ? null : v.key, page: null, open: null })}
            className={cn(
              "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
              view === v.key ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
            )}
          >
            {v.label}
            {counts[v.key] > 0 && <span className="rounded-xs bg-sunken px-1.5 text-xs leading-[18px] text-text-2 tabular-nums">{formatCount(counts[v.key])}</span>}
          </button>
        ))}
      </nav>

      {view === "to_request" && due.length > 0 && (
        <BulkAsk due={due} isPm={isPm} currency={currency} today={today} onAskOne={setAsking} onNotice={setNotice} />
      )}

      {(view !== "to_request" || total > 0 || due.length === 0) && (
        <DataTable
          id="payments"
          noun={{ one: "payment", many: "payments" }}
          columns={columns}
          rows={rows}
          total={total}
          getRowId={(r) => r.id}
          params={params}
          defaults={PAYMENTS_TABLE}
          searchPlaceholder="Search number, vendor or purchase order"
          inBrowser={inBrowser}
          openRowId={null}
          onOpenRow={(r) => router.push(`/admin/procurement/${encodeURIComponent(r.poCode)}`)}
          empty={
            <TableMessage icon={Wallet}>
              {view === "to_request"
                ? "No payment is due."
                : view === "waiting"
                  ? "No payment is waiting for approval."
                  : view === "to_pay"
                    ? "Nothing is waiting to be paid."
                    : view === "paid"
                      ? "Nothing has been paid yet."
                      : "No payments yet. The Procurement Manager asks for one once a part of a purchase order is due."}
            </TableMessage>
          }
          renderCard={(r) => (
            <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
              <span className="id text-text-3">{r.code}</span>
              <PaymentChip status={r.status} className="justify-self-end" />
              <span className="col-span-2 text-sm font-medium">{r.vendorName}</span>
              <span className="col-span-2 text-small text-text-2 tabular-nums">
                {r.poCode} · {money(r.amount)}
                {r.myApprovalId ? " · waiting for you" : ""}
              </span>
            </span>
          )}
        />
      )}

      {asking && (
        <RequestPaymentDialog
          key={asking.part.id}
          title={`Ask for payment: ${asking.part.label} of ${asking.poCode}`}
          left={leftToRequest(asking.part)}
          currency={currency}
          target={{ poId: asking.poId, partId: asking.part.id }}
          onClose={() => setAsking(null)}
          onDone={(r) => {
            setNotice(r);
            setAsking(null);
          }}
        />
      )}
    </>
  );
}
