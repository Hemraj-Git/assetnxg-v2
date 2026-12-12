"use client";

import { useMoney } from "@/components/org-format";
import { useState, useTransition, type ReactNode } from "react";
import { Ban, CircleCheck, CircleDashed, CircleX, Hourglass, RotateCcw, TriangleAlert, Undo2, Wallet, type LucideIcon } from "lucide-react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { recordPayment, requestPayment, resubmitPayment, type PaymentResult } from "@/lib/payment-actions";
import { PAYMENT_STATUS_LABEL, PAYMENT_STATUS_TONE, readAmount, type PaymentStatus } from "@/lib/payments";
import { PAYMENT_MODES, PAYMENT_MODE_LABEL, parseAmount, type PaymentMode, type Tone } from "@/lib/procurement";
import { recordPaymentSchema, requestPaymentSchema, type RecordPaymentValues, type RequestPaymentValues } from "@/lib/schemas/payment";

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
 *  that was sent back and sends it again. React Hook Form: each field shows
 *  its own problem. */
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
  const { amount } = useMoney();
  const [schema] = useState(() => requestPaymentSchema(left));
  const form = useZodForm<RequestPaymentValues>(schema, {
    amount: String(initial?.amount ?? left),
    remarks: initial?.remarks ?? "",
    invoiceNo: initial?.invoiceNo ?? "",
    invoiceDate: initial?.invoiceDate ?? "",
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((input) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = "paymentId" in target ? await resubmitPayment(target.paymentId, input) : await requestPayment(target.poId, target.partId, input);
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <FormProvider {...form}>
      <FormShell
        inline={inline}
        title={title}
        pending={pending}
        onClose={onClose}
        description={<>It goes for approval, then to Accounts to pay. Up to {currency} {amount(left)}.</>}
        footer={
          <>
            {!inline && (
              <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
                Back
              </Button>
            )}
            <Button type="button" loading={pending} onClick={() => void submit()}>
              {"paymentId" in target ? "Send again" : "Send for approval"}
            </Button>
          </>
        }
      >
        <FormRootError />
        <FormText label={`Amount (${currency})`} name="amount" inputMode="decimal" className="sm:max-w-56" />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormText label="Invoice or proforma number" name="invoiceNo" optional maxLength={80} />
          <FormDate label="Invoice date" name="invoiceDate" optional />
        </div>
        <FormTextarea label="Remarks" name="remarks" optional rows={2} maxLength={1000} />
        <p className="text-xs text-text-3">Add the invoice or proforma to the payment once it is made.</p>
      </FormShell>
    </FormProvider>
  );
}

/** Accounts records what was paid: the amount, the TDS taken off it, how,
 *  when and the reference. React Hook Form: each field shows its own problem. */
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
  const { amount } = useMoney();
  const [schema] = useState(() => recordPaymentSchema(left));
  const form = useZodForm<RecordPaymentValues>(schema, {
    paidOn: today,
    mode: defaultMode ?? "neft_rtgs",
    reference: "",
    gross: String(left),
    tds: "",
    remarks: "",
  });
  const [pending, start] = useTransition();
  const [mode, gross, tds] = useWatch({ control: form.control, name: ["mode", "gross", "tds"] });
  const read = readAmount(gross ?? "", left);
  const tdsValue = parseAmount(tds ?? "");
  const net = "value" in read && tdsValue !== "bad" ? Math.round((read.value - (tdsValue ?? 0)) * 100) / 100 : null;
  const submit = form.handleSubmit((input) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await recordPayment(paymentId, input);
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <FormProvider {...form}>
      <FormShell
        inline={inline}
        title={`Record a payment on ${code}`}
        pending={pending}
        onClose={onClose}
        description={
          <>
            {vendorName} · {currency} {amount(left)} to pay
          </>
        }
        footer={
          <>
            {!inline && (
              <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
                Back
              </Button>
            )}
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Record the payment
            </Button>
          </>
        }
      >
        <FormRootError />
        {bankDetails && (
          <p className="rounded-sm border border-border bg-sunken p-2.5 text-small whitespace-pre-line">
            <span className="block text-xs text-text-3">The vendor&apos;s bank details</span>
            {bankDetails}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormDate label="Paid on" name="paidOn" />
          <FormSelect label="How" name="mode" options={PAYMENT_MODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))} />
          <FormText label={`Amount (${currency})`} name="gross" inputMode="decimal" />
          <FormText label={`TDS taken off (${currency})`} name="tds" optional inputMode="decimal" />
        </div>
        <FormText label="Reference" name="reference" optional={mode === "cash"} maxLength={120} placeholder="UTR or cheque number" />
        <FormTextarea label="Remarks" name="remarks" optional rows={2} maxLength={1000} />
        {net !== null && (
          <p className="text-small text-text-2 tabular-nums">
            Goes to the vendor: {currency} {amount(net)}
          </p>
        )}
      </FormShell>
    </FormProvider>
  );
}
