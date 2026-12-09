"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, CircleCheck, CircleSlash, CircleX, Hourglass, Pencil, RotateCcw, Undo2, Wallet, X, type LucideIcon } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { DetailDrawer, DrawerFacts, DrawerHeader, DrawerSection, DrawerTabs, StageBar } from "@/components/ui/detail-drawer";
import { paymentStages } from "@/lib/procurement-stages";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { cancelPayment, decidePayment, reversePayment } from "@/lib/payment-actions";
import { PAYMENT_VIEWS, dueText, leftToRequest, partState, type PaymentView } from "@/lib/payments";
import type { PartToRequest, PaymentDetail, PaymentMade, PaymentRow } from "@/lib/payments-server";
import { APPROVAL_STATUS_LABEL, PAYMENT_MODE_LABEL, type ApprovalStatus } from "@/lib/procurement";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { PaymentChip, RecordPaymentDialog, RequestPaymentDialog, StateChip } from "../payment-parts";
import { ProcurementFilesPanel } from "../procurement-files-panel";
import { SimpleDialog } from "../purchase-orders/po-dialogs";
import { PAYMENTS_TABLE } from "./payments-table";

type Notice = { error: string | null; success: string | null };
type Dialogs = "approve" | "send_back" | "reject" | "pay" | "resubmit" | "cancel" | null;

const STEP_ICON: Record<ApprovalStatus, LucideIcon> = { waiting: Hourglass, pending: Hourglass, approved: CircleCheck, sent_back: Undo2, rejected: CircleX, cancelled: CircleSlash };

export function PaymentsView({
  rows,
  total,
  params,
  view,
  start: startView,
  counts,
  due,
  open,
  currency,
  timeZone,
  today,
  todayText,
  isPm,
  isAccounts,
  poDesk,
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
  open: PaymentDetail | null;
  currency: string;
  timeZone: string;
  today: string;
  /** Today, DD-MM-YYYY. */
  todayText: string;
  isPm: boolean;
  isAccounts: boolean;
  /** Can open Purchase orders (the procurement roles; Admins see the number only). */
  poDesk: boolean;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [asking, setAsking] = useState<PartToRequest | null>(null);
  const [reversing, setReversing] = useState<PaymentMade | null>(null);
  const [busy, start] = useTransition();
  const money = (n: number) => `${currency} ${formatAmount(n)}`;
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    start(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  };
  const finish = (r: Notice) => {
    setNotice(r);
    if (!r.error) {
      setDialog(null);
      setAsking(null);
      setReversing(null);
    }
  };
  const run = (task: () => Promise<Notice>) => start(async () => finish(await task()));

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
          {formatAmount(row.original.amount)}
          {row.original.paid > 0 && row.original.paid < row.original.amount && <span className="block text-xs text-text-3">{formatAmount(row.original.paid)} paid</span>}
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

  const left = open ? Math.round((open.amount - open.paid) * 100) / 100 : 0;
  const canPay = open !== null && isAccounts && !open.iTookPart && (open.status === "approved" || open.status === "part_paid");
  const canCancel = open !== null && isPm && open.paid === 0 && ["pending_approval", "sent_back", "approved"].includes(open.status);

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
        <section aria-label="Parts due" className="flex flex-col gap-2">
          <h2 className="text-card-title">Due, not asked for ({formatCount(due.length)})</h2>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
            {due.map((d) => (
              <li key={d.part.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{d.vendorName}</span>
                  <span className="block text-small text-text-2">
                    <PoCode id={d.poId} code={d.poCode} link={poDesk} />{" "}
                    · {d.part.label} · {dueText(d.part, d.service)}
                  </span>
                </span>
                <StateChip state={partState(d.part, today)} />
                <span className="font-medium tabular-nums">{money(d.left)}</span>
                {isPm && (
                  <Button size="sm" onClick={() => setAsking(d)}>
                    <Wallet aria-hidden /> Ask for payment
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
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
          openRowId={open?.id ?? null}
          onOpenRow={(r) => go({ open: open?.id === r.id ? null : r.id, view: view === startView ? null : view })}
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

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go({ open: null })} layout="wide">
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.vendorName}
              chips={<PaymentChip status={open.status} />}
              stages={<StageBar label="Where it stands" stages={paymentStages(open.status)} />}
              actions={
                <>
                  {open.myApprovalId && (
                    <>
                      <Button onClick={() => setDialog("approve")}>
                        <Check aria-hidden /> Approve
                      </Button>
                      <Button variant="secondary" onClick={() => setDialog("send_back")}>
                        <Undo2 aria-hidden /> Send back
                      </Button>
                      <Button variant="ghost" onClick={() => setDialog("reject")}>
                        <X aria-hidden /> Reject
                      </Button>
                    </>
                  )}
                  {canPay && (
                    <Button onClick={() => setDialog("pay")}>
                      <Wallet aria-hidden /> Record payment
                    </Button>
                  )}
                  {isPm && open.status === "sent_back" && (
                    <Button onClick={() => setDialog("resubmit")}>
                      <Pencil aria-hidden /> Change and send again
                    </Button>
                  )}
                  {canCancel && (
                    <Button variant="ghost" onClick={() => setDialog("cancel")}>
                      <X aria-hidden /> Cancel
                    </Button>
                  )}
                </>
              }
            />
            {/* Owner, 10-12-2026: a wide window with tabs, as for orders. */}
            <DrawerTabs
              key={open.id}
              tabs={[
                { id: "payment", label: "Payment", content: <>
              <DrawerSection title="Payment">
                <DrawerFacts
                  items={[
                    {
                      label: "For",
                      value: (
                        <>
                          <PoCode id={open.poId} code={open.poCode} link={poDesk} />{" "}
                          · {open.title}
                        </>
                      ),
                    },
                    { label: "Part", value: open.partLabel },
                    { label: "Amount", value: `${money(open.amount)} of ${money(open.poTotal)}` },
                    { label: "Paid", value: open.paid ? money(open.paid) : "—" },
                    ...(left > 0 && open.status !== "rejected" && open.status !== "cancelled" ? [{ label: "Still to pay", value: money(left) }] : []),
                    { label: "Invoice", value: [open.invoiceNo, open.invoiceDate ? formatDate(open.invoiceDate) : null].filter(Boolean).join(" · ") || "—" },
                    { label: "Asked for by", value: `${open.requestedBy}, ${when(open.requestedAt)}` },
                    { label: "Remarks", value: open.remarks ?? "—" },
                    ...(open.closedReason ? [{ label: open.status === "rejected" ? "Rejected because" : "Cancelled because", value: open.closedReason }] : []),
                    ...(open.bankDetails ? [{ label: "Vendor's bank details", value: <span className="whitespace-pre-line">{open.bankDetails}</span> }] : []),
                  ]}
                />
                {isAccounts && open.iTookPart && (open.status === "approved" || open.status === "part_paid") && (
                  <p className="text-small text-text-2">You asked for or approved this payment, so someone else in Accounts records it.</p>
                )}
              </DrawerSection>
              <DrawerSection title={`Payments made (${open.payments.filter((p) => p.kind === "payment" && !p.reversed).length})`}>
                {open.payments.length === 0 ? (
                  <p className="text-small text-text-3">None yet.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
                    {open.payments.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-2.5">
                        <span className="min-w-0 flex-1 text-cell">
                          <span className={cn("block font-medium", p.reversed && "text-text-3 line-through")}>
                            {p.kind === "reversal" ? "Reversed" : p.mode ? PAYMENT_MODE_LABEL[p.mode] : "Paid"} · {formatDate(p.paidOn)}
                          </span>
                          <span className="block text-small text-text-2">
                            {[p.reference, p.kind === "payment" && p.tds > 0 ? `TDS ${money(p.tds)}, to the vendor ${money(p.net)}` : null, p.recordedBy, p.remarks ? `“${p.remarks}”` : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-1">
                          <span className="text-cell tabular-nums">
                            {p.kind === "reversal" ? "−" : ""}
                            {money(p.gross)}
                          </span>
                          {isAccounts && !open.iTookPart && p.kind === "payment" && !p.reversed && open.poStatus !== "cancelled" && (
                            <Button size="sm" variant="ghost" onClick={() => setReversing(p)}>
                              <RotateCcw aria-hidden /> Reverse
                            </Button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </DrawerSection>
                  </> },
                { id: "approvals", label: "Approvals", content: <>
              <DrawerSection title="Approvals">
                {open.approvals.length === 0 ? (
                  <p className="text-small text-text-3">No approval was needed.</p>
                ) : (
                  <ol className="flex flex-col gap-2.5">
                    {open.approvals.map((a) => (
                      <li key={a.id} className="flex flex-col gap-0.5 border-l-2 border-border pl-3">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-medium">{a.label}</span>
                          <StatusChip tone={a.status === "approved" ? "success" : a.status === "sent_back" ? "warning" : a.status === "rejected" ? "danger" : a.status === "pending" ? "info" : "neutral"} icon={STEP_ICON[a.status]}>
                            {APPROVAL_STATUS_LABEL[a.status]}
                          </StatusChip>
                          {open.approvals.some((x) => x.round !== a.round) && <span className="text-xs text-text-3">round {a.round}</span>}
                        </span>
                        {a.routeNote && a.status === "pending" && <span className="text-small text-text-3">{a.routeNote}</span>}
                        {a.decidedAt && (
                          <span className="text-small text-text-2">
                            {a.decidedByName}, {when(a.decidedAt)}
                            {a.remarks ? `: “${a.remarks}”` : ""}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </DrawerSection>
                  </> },
                { id: "files", label: "Files and history", count: open.files.length, content: <>
              <DrawerSection title="Files">
                <ProcurementFilesPanel table="payment_requests" recordId={open.id} files={open.files} kinds={isAccounts ? ["payment_proof", "invoice", "other"] : ["invoice", "proforma", "other"]} canAdd={isPm || isAccounts} />
              </DrawerSection>
              <DrawerSection title={`History (${open.events.length})`}>
                <ol className="flex flex-col gap-2 border-l border-border pl-3 text-cell">
                  {open.events.map((e) => (
                    <li key={e.id}>
                      {e.summary}
                      {e.amount !== null ? <span className="text-text-2 tabular-nums"> · {money(e.amount)}</span> : null}
                      <span className="block text-xs text-text-3">
                        {when(e.at)}
                        {e.actorName ? ` · ${e.actorName}` : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              </DrawerSection>
                  </> },
              ]}
            />
          </>
        )}
      </DetailDrawer>

      {asking && (
        <RequestPaymentDialog
          key={asking.part.id}
          title={`Ask for payment: ${asking.part.label} of ${asking.poCode}`}
          left={leftToRequest(asking.part)}
          currency={currency}
          target={{ poId: asking.poId, partId: asking.part.id }}
          onClose={() => setAsking(null)}
          onDone={(r) => {
            finish(r);
            if (r.id) go({ open: r.id, view: "all" });
          }}
        />
      )}
      {open && dialog === "resubmit" && (
        <RequestPaymentDialog
          title={`Change ${open.code}`}
          left={open.partLeft}
          currency={currency}
          target={{ paymentId: open.id }}
          initial={{ amount: open.amount, remarks: open.remarks, invoiceNo: open.invoiceNo, invoiceDate: open.invoiceDate ? formatDate(open.invoiceDate) : "" }}
          onClose={() => setDialog(null)}
          onDone={finish}
        />
      )}
      {open && dialog === "pay" && (
        <RecordPaymentDialog
          paymentId={open.id}
          code={open.code}
          vendorName={open.vendorName}
          bankDetails={open.bankDetails}
          defaultMode={open.poPaymentMode}
          left={left}
          currency={currency}
          today={todayText}
          onClose={() => setDialog(null)}
          onDone={finish}
        />
      )}
      {open && open.myApprovalId && (dialog === "approve" || dialog === "send_back" || dialog === "reject") && (
        <SimpleDialog
          title={dialog === "approve" ? `Approve ${open.code}` : dialog === "reject" ? `Reject ${open.code}` : `Send ${open.code} back`}
          description={
            dialog === "approve"
              ? `${money(open.amount)} to ${open.vendorName}. It goes to the next step, or to Accounts to pay.`
              : dialog === "reject"
                ? "It is closed. The amount can be asked for again."
                : "It goes back to the Procurement Manager to change and send again."
          }
          fields={[dialog === "approve" ? { key: "remarks", label: "Remarks (optional)", initial: "", multiline: true } : { key: "remarks", label: dialog === "reject" ? "Why is it rejected?" : "What should change?", initial: "", required: true, multiline: true }]}
          button={dialog === "approve" ? "Approve" : dialog === "reject" ? "Reject" : "Send back"}
          destructive={dialog === "reject"}
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => run(() => decidePayment(open.myApprovalId!, dialog, v.remarks))}
        />
      )}
      {open && dialog === "cancel" && (
        <SimpleDialog
          title={`Cancel ${open.code}?`}
          description="Nothing has been paid on it. The amount can be asked for again."
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Cancel the request"
          destructive
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => run(() => cancelPayment(open.id, v.why))}
        />
      )}
      {reversing && (
        <SimpleDialog
          title="Reverse this payment?"
          description={`${money(reversing.gross)} paid on ${formatDate(reversing.paidOn)}${reversing.reference ? ` (${reversing.reference})` : ""}. Both stay on record, and the amount is to pay again.`}
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Reverse"
          destructive
          pending={busy}
          onClose={() => setReversing(null)}
          onConfirm={(v) => run(() => reversePayment(reversing.id, v.why))}
        />
      )}
    </>
  );
}

/** The PO number: a link for those who can open Purchase orders, else text
 *  (a link would lead them to "Page not found"; audit L3, 08-12-2026). */
function PoCode({ id, code, link }: { id: string; code: string; link: boolean }) {
  return link ? (
    <Link href={`/admin/procurement/purchase-orders?view=all&open=${id}`} className="id">
      {code}
    </Link>
  ) : (
    <span className="id">{code}</span>
  );
}
