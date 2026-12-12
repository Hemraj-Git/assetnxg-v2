"use client";

import { useMoney } from "@/components/org-format";
import { useState, useTransition } from "react";
import { Pencil, RotateCcw, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate, formatTime } from "@/lib/dates";
import { cancelPayment, decidePayment, reversePayment } from "@/lib/payment-actions";
import type { PaymentDetail, PaymentMade } from "@/lib/payments-server";
import { APPROVAL_STATUS_LABEL, PAYMENT_MODE_LABEL } from "@/lib/procurement";
import { cn } from "cn";
import { PaymentChip, RecordPaymentDialog, RequestPaymentDialog } from "../payment-parts";
import { ProcurementFilesPanel } from "../procurement-files-panel";
import { SimpleDialog } from "../purchase-orders/po-dialogs";
import { Decide } from "./decide";

type Notice = { error: string | null; success: string | null };

export type PaymentPeople = { isPm: boolean; isAccounts: boolean };

const left = (p: PaymentDetail) => Math.round((p.amount - p.paid) * 100) / 100;
export const canPay = (p: PaymentDetail, who: PaymentPeople) => who.isAccounts && !p.iTookPart && (p.status === "approved" || p.status === "part_paid");

/** A payment request on the purchase file (owner, 10-12-2026): what it is,
 *  its approvals, the payments made, and the actions of whoever's turn it is,
 *  in place. */
export function PaymentCard({
  p,
  who,
  currency,
  timeZone,
  today,
  focus = false,
  onNotice,
}: {
  p: PaymentDetail;
  who: PaymentPeople;
  currency: string;
  timeZone: string;
  /** DD-MM-YYYY. */
  today: string;
  /** Shown in the Next step panel: only what this person does now. */
  focus?: boolean;
  onNotice: (n: Notice) => void;
}) {
  const { amount } = useMoney();
  const [busy, start] = useTransition();
  const [mode, setMode] = useState<"pay" | "change" | null>(focus && canPay(p, who) ? "pay" : null);
  const [dialog, setDialog] = useState<"cancel" | { reverse: PaymentMade } | null>(null);
  const money = (n: number) => `${currency} ${amount(n)}`;
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const run = (task: () => Promise<Notice>, after?: () => void) =>
    start(async () => {
      const r = await task();
      onNotice(r);
      if (!r.error) after?.();
    });
  const payable = canPay(p, who);
  const cancellable = who.isPm && p.paid === 0 && ["pending_approval", "sent_back", "approved"].includes(p.status);
  const owing = left(p);

  return (
    <div className={cn("flex flex-col gap-3", !focus && "rounded-md border border-border p-3.5")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="id font-medium">{p.code}</span>
        <PaymentChip status={p.status} />
        <span className="text-cell font-medium">{p.partLabel}</span>
        <span className="ml-auto text-cell tabular-nums">
          {money(p.amount)}
          {p.paid > 0 && p.paid < p.amount ? <span className="text-text-2"> · {money(owing)} still to pay</span> : null}
        </span>
      </div>
      <p className="text-small text-text-2">
        Asked for by {p.requestedBy}, {when(p.requestedAt)}
        {p.invoiceNo || p.invoiceDate ? ` · invoice ${[p.invoiceNo, p.invoiceDate ? formatDate(p.invoiceDate) : null].filter(Boolean).join(", ")}` : ""}
        {p.remarks ? ` · “${p.remarks}”` : ""}
        {p.currentStep ? ` · now with ${p.currentStep}` : ""}
        {p.closedReason ? ` · ${p.status === "rejected" ? "rejected" : "cancelled"}: “${p.closedReason}”` : ""}
      </p>

      {/* Approvals, in order */}
      {!focus && (
        <ol className="flex flex-wrap gap-x-4 gap-y-1 text-small">
          {p.approvals.length === 0 ? (
            <li className="text-text-3">No approval was needed.</li>
          ) : (
            p.approvals.map((a) => (
              <li key={a.id} className={cn(a.status === "pending" ? "font-medium text-primary-ink" : a.status === "approved" ? "text-text" : "text-text-3")}>
                {a.label}: {APPROVAL_STATUS_LABEL[a.status]}
                {a.decidedAt ? ` ${formatDate(a.decidedAt, timeZone).slice(0, 5)}` : ""}
                {a.remarks ? ` “${a.remarks}”` : ""}
              </li>
            ))
          )}
        </ol>
      )}

      {/* My turn */}
      {p.myApprovalId && (
        <Decide
          busy={busy}
          intro={focus ? <>{money(p.amount)} to {p.vendorName} for {p.partLabel.toLowerCase()}. After you, {p.approvals.filter((a) => a.status === "waiting").map((a) => a.label).join(", then ") || "Accounts pays"}.</> : undefined}
          sendBackLabel="Send back to the Manager"
          sendBackHint="Send back: it goes to the Manager to change and send again. Reject: closed; the part can be asked for again."
          onDecide={(d, remarks) => run(() => decidePayment(p.myApprovalId!, d, remarks))}
        />
      )}
      {who.isAccounts && p.iTookPart && (p.status === "approved" || p.status === "part_paid") && (
        <p className="text-small text-text-2">You asked for or approved this payment, so someone else in Accounts records it.</p>
      )}
      {payable && mode !== "pay" && (
        <div>
          <Button onClick={() => setMode("pay")}>
            <Wallet aria-hidden /> Record the payment
          </Button>
        </div>
      )}
      {payable && mode === "pay" && (
        <div className="rounded-md border border-border bg-sunken/40 p-3.5">
          <RecordPaymentDialog
            inline
            paymentId={p.id}
            code={p.code}
            vendorName={p.vendorName}
            bankDetails={p.bankDetails}
            defaultMode={p.poPaymentMode}
            left={owing}
            currency={currency}
            today={today}
            onClose={() => setMode(null)}
            onDone={(r) => {
              onNotice(r);
              setMode(null);
            }}
          />
        </div>
      )}
      {who.isPm && p.status === "sent_back" && (
        <div className="flex flex-col gap-2">
          {mode !== "change" ? (
            <div>
              <Button onClick={() => setMode("change")}>
                <Pencil aria-hidden /> Change and send again
              </Button>
            </div>
          ) : (
            <div className="rounded-md border border-border bg-sunken/40 p-3.5">
              <RequestPaymentDialog
                inline
                title={`Change ${p.code}`}
                left={p.partLeft}
                currency={currency}
                target={{ paymentId: p.id }}
                initial={{ amount: p.amount, remarks: p.remarks, invoiceNo: p.invoiceNo, invoiceDate: p.invoiceDate ? formatDate(p.invoiceDate) : "" }}
                onClose={() => setMode(null)}
                onDone={(r) => {
                  onNotice(r);
                  setMode(null);
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Payments made */}
      {!focus && p.payments.length > 0 && (
        <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
          {p.payments.map((m) => (
            <li key={m.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-2.5">
              <span className="min-w-0 flex-1 text-cell">
                <span className={cn("block font-medium", m.reversed && "text-text-3 line-through")}>
                  {m.kind === "reversal" ? "Reversed" : m.mode ? PAYMENT_MODE_LABEL[m.mode] : "Paid"} · {formatDate(m.paidOn)}
                </span>
                <span className="block text-small text-text-2">
                  {[m.reference, m.kind === "payment" && m.tds > 0 ? `TDS ${money(m.tds)}, to the vendor ${money(m.net)}` : null, m.recordedBy, m.remarks ? `“${m.remarks}”` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1">
                <span className="text-cell tabular-nums">
                  {m.kind === "reversal" ? "−" : ""}
                  {money(m.gross)}
                </span>
                {who.isAccounts && !p.iTookPart && m.kind === "payment" && !m.reversed && p.poStatus !== "cancelled" && (
                  <Button size="sm" variant="ghost" onClick={() => setDialog({ reverse: m })}>
                    <RotateCcw aria-hidden /> Reverse
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {!focus && (
        <details className="text-small">
          <summary className="cursor-pointer text-text-2">Files ({p.files.length})</summary>
          <div className="mt-2">
            <ProcurementFilesPanel
              table="payment_requests"
              recordId={p.id}
              files={p.files}
              kinds={who.isAccounts ? ["payment_proof", "invoice", "other"] : ["invoice", "proforma", "other"]}
              canAdd={who.isPm || who.isAccounts}
            />
          </div>
        </details>
      )}
      {!focus && cancellable && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setDialog("cancel")}>
            <X aria-hidden /> Cancel the request
          </Button>
        </div>
      )}

      {dialog === "cancel" && (
        <SimpleDialog
          title={`Cancel ${p.code}?`}
          description="Nothing has been paid on it. The amount can be asked for again."
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Cancel the request"
          destructive
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => run(() => cancelPayment(p.id, v.why), () => setDialog(null))}
        />
      )}
      {dialog && typeof dialog === "object" && (
        <SimpleDialog
          title="Reverse this payment?"
          description={`${money(dialog.reverse.gross)} paid on ${formatDate(dialog.reverse.paidOn)}${dialog.reverse.reference ? ` (${dialog.reverse.reference})` : ""}. Both stay on record, and the amount is to pay again.`}
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Reverse"
          destructive
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => run(() => reversePayment(dialog.reverse.id, v.why), () => setDialog(null))}
        />
      )}
    </div>
  );
}
