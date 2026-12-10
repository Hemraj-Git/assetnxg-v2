"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Ban, CircleCheck, CircleDashed, CircleX, Hourglass, RotateCcw, TriangleAlert, Undo2, Wallet, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatAmount } from "@/lib/money";
import { recordPayment, requestPayment, resubmitPayment, type PaymentResult } from "@/lib/payment-actions";
import { PAYMENT_STATUS_LABEL, PAYMENT_STATUS_TONE, readAmount, type PaymentStatus } from "@/lib/payments";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL, parseAmount, type PaymentMode, type Tone } from "@/lib/procurement";
import { cn } from "cn";

// Pieces shared by the purchase order's drawer and the Payments page.

const ICON: Record<PaymentStatus, LucideIcon> = {
  pending_approval: Hourglass,
  sent_back: Undo2,
  approved: Wallet,
  part_paid: RotateCcw,
  paid: CircleCheck,
  rejected: CircleX,
  cancelled: Ban,
};

export function PaymentChip({ status, className }: { status: PaymentStatus; className?: string }) {
  return (
    <StatusChip tone={PAYMENT_STATUS_TONE[status]} icon={ICON[status]} className={className}>
      {PAYMENT_STATUS_LABEL[status]}
    </StatusChip>
  );
}

const TONE_ICON: Record<Tone, LucideIcon> = { neutral: CircleDashed, info: Hourglass, warning: Wallet, success: CircleCheck, danger: TriangleAlert };
export function StateChip({ state }: { state: { text: string; tone: Tone } }) {
  return (
    <StatusChip tone={state.tone} icon={TONE_ICON[state.tone]}>
      {state.text}
    </StatusChip>
  );
}

function Remarks({ id, label, value, onChange, max = 1000 }: { id: string; label: string; value: string; onChange: (v: string) => void; max?: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label} <span className="text-xs font-normal text-text-3">(optional)</span>
      </label>
      <textarea id={id} rows={2} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
    </div>
  );
}

/** A form shown as a dialog, or inline on the purchase file (owner,
 *  10-12-2026: the purchase file does its work in place, not in windows). */
function FormShell({ inline, title, description, pending, onClose, footer, children }: { inline: boolean; title: string; description: ReactNode; pending: boolean; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  if (inline) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-small text-text-2">{description}</p>
        {children}
        <div className="flex flex-wrap justify-end gap-2">{footer}</div>
      </div>
    );
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">{children}</div>
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The Procurement Manager asks for a part to be paid, or changes a request
 *  that was sent back and sends it again. */
export function RequestPaymentDialog({
  title,
  left,
  currency,
  target,
  initial,
  inline = false,
  onClose,
  onDone,
}: {
  title: string;
  inline?: boolean;
  /** What can be asked for. */
  left: number;
  currency: string;
  target: { poId: string; partId: string } | { paymentId: string };
  initial?: { amount: number; remarks: string | null; invoiceNo: string | null; invoiceDate: string };
  onClose: () => void;
  onDone: (r: PaymentResult) => void;
}) {
  const [amount, setAmount] = useState(String(initial?.amount ?? left));
  const [remarks, setRemarks] = useState(initial?.remarks ?? "");
  const [invoiceNo, setInvoiceNo] = useState(initial?.invoiceNo ?? "");
  const [invoiceDate, setInvoiceDate] = useState(initial?.invoiceDate ?? "");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const read = readAmount(amount, left);
  const problem = "error" in read ? read.error : null;
  return (
    <FormShell
      inline={inline}
      title={title}
      pending={pending}
      onClose={onClose}
      description={<>It goes for approval, then to Accounts to pay. Up to {currency} {formatAmount(left)}.</>}
      footer={<>
          {!inline && (
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          )}
          <Button
            type="button"
            loading={pending}
            onClick={() => {
              setTried(true);
              if (problem) return;
              start(async () => {
                const input = { amount, remarks, invoiceNo, invoiceDate };
                const r = "paymentId" in target ? await resubmitPayment(target.paymentId, input) : await requestPayment(target.poId, target.partId, input);
                if (r.error) setError(r.error);
                else onDone(r);
              });
            }}
          >
            {"paymentId" in target ? "Send again" : "Send for approval"}
          </Button>
      </>}
    >
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <TextField label={`Amount (${currency})`} name="rp-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={tried ? (problem ?? undefined) : undefined} className="sm:max-w-56" />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Invoice or proforma number" name="rp-invoice" optional maxLength={80} value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
            <DateField label="Invoice date" name="rp-date" optional value={invoiceDate} onChange={setInvoiceDate} />
          </div>
          <Remarks id="rp-remarks" label="Remarks" value={remarks} onChange={setRemarks} />
          <p className="text-xs text-text-3">Add the invoice or proforma to the payment once it is made.</p>
    </FormShell>
  );
}

/** Accounts records what was paid: the amount, the TDS taken off it, how,
 *  when and the reference. */
export function RecordPaymentDialog({
  paymentId,
  code,
  vendorName,
  bankDetails,
  defaultMode,
  left,
  currency,
  today,
  inline = false,
  onClose,
  onDone,
}: {
  paymentId: string;
  inline?: boolean;
  code: string;
  vendorName: string;
  bankDetails: string | null;
  /** The PO's payment mode, if it has one. */
  defaultMode?: PaymentMode | null;
  left: number;
  currency: string;
  /** DD-MM-YYYY. */
  today: string;
  onClose: () => void;
  onDone: (r: PaymentResult) => void;
}) {
  const [paidOn, setPaidOn] = useState(today);
  const [mode, setMode] = useState<PaymentMode>(defaultMode ?? "neft_rtgs");
  const [reference, setReference] = useState("");
  const [gross, setGross] = useState(String(left));
  const [tds, setTds] = useState("");
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const read = readAmount(gross, left);
  const tdsValue = parseAmount(tds);
  const tdsProblem = tdsValue === "bad" ? "Enter the TDS as a number." : "value" in read && (tdsValue ?? 0) > read.value ? "It can't be more than the amount." : null;
  const refProblem = mode !== "cash" && !reference.trim() ? "Needed, e.g. the UTR or cheque number." : null;
  const net = "value" in read && tdsValue !== "bad" ? Math.round((read.value - (tdsValue ?? 0)) * 100) / 100 : null;
  return (
    <FormShell
      inline={inline}
      title={`Record a payment on ${code}`}
      pending={pending}
      onClose={onClose}
      description={<>{vendorName} · {currency} {formatAmount(left)} to pay</>}
      footer={<>
          {!inline && (
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          )}
          <Button
            type="button"
            loading={pending}
            onClick={() => {
              setTried(true);
              if ("error" in read || tdsProblem || refProblem) return;
              start(async () => {
                const r = await recordPayment(paymentId, { paidOn, mode, reference, gross, tds, remarks });
                if (r.error) setError(r.error);
                else onDone(r);
              });
            }}
          >
            Record the payment
          </Button>
      </>}
    >
          {error && <FormMessage tone="error">{error}</FormMessage>}
          {bankDetails && (
            <p className="rounded-sm border border-border bg-sunken p-2.5 text-small whitespace-pre-line">
              <span className="block text-xs text-text-3">The vendor&apos;s bank details</span>
              {bankDetails}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <DateField label="Paid on" name="rc-on" value={paidOn} onChange={setPaidOn} />
            <SelectField label="How" name="rc-mode" value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} options={PAYMENT_MODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))} />
            <TextField label={`Amount (${currency})`} name="rc-gross" inputMode="decimal" value={gross} onChange={(e) => setGross(e.target.value)} error={tried && "error" in read ? read.error : undefined} />
            <TextField label={`TDS taken off (${currency})`} name="rc-tds" optional inputMode="decimal" value={tds} onChange={(e) => setTds(e.target.value)} error={tried ? (tdsProblem ?? undefined) : undefined} />
          </div>
          <TextField label="Reference" name="rc-ref" optional={mode === "cash"} maxLength={120} placeholder="UTR or cheque number" value={reference} onChange={(e) => setReference(e.target.value)} error={tried ? (refProblem ?? undefined) : undefined} />
          <Remarks id="rc-remarks" label="Remarks" value={remarks} onChange={setRemarks} />
          {net !== null && (
            <p className="text-small text-text-2 tabular-nums">
              Goes to the vendor: {currency} {formatAmount(net)}
            </p>
          )}
    </FormShell>
  );
}
