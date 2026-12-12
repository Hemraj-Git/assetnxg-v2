"use client";

import { useMoney } from "@/components/org-format";
import { Controller, FormProvider } from "react-hook-form";
import { FormRootError, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { poScheduleSchema, type PoScheduleValues } from "@/lib/schemas/payment";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Pencil, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { savePaymentSchedule } from "@/lib/payment-actions";
import { dueText, isDue, leftToRequest, partState, planForKind, type PartDraft, type SchedulePart } from "@/lib/payments";
import type { PaymentRow } from "@/lib/payments-server";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { cn } from "cn";
import { PartsEditor } from "../parts-editor";
import { PaymentChip, RequestPaymentDialog, StateChip } from "../payment-parts";

type Notice = { error: string | null; success: string | null };
export type PaymentPlan = { id: string; name: string; parts: PartDraft[]; isDefault: boolean };

const WITH_VENDOR = ["issued", "acknowledged", "part_received", "received"];

/** How a purchase order is paid (owner, 01-12-2026): its parts, what has
 *  been asked for and paid on each, and the payments made. The Procurement
 *  Manager sets the schedule on a draft, and asks for a part once it is due. */
export function PaymentSection({
  po,
  schedule,
  payments,
  plans,
  isPm,
  currency,
  today,
  listPayments = true,
  onNotice,
}: {
  po: PoDetail;
  schedule: SchedulePart[];
  payments: PaymentRow[];
  plans: PaymentPlan[];
  isPm: boolean;
  currency: string;
  /** Today, ISO, in the client's time zone. */
  today: string;
  /** The short list of payments (the purchase file shows them in full instead). */
  listPayments?: boolean;
  onNotice: (n: Notice) => void;
}) {
  const { amount } = useMoney();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<SchedulePart | null>(null);
  const service = po.kind === "service";
  const canSet = isPm && (po.status === "draft" || (schedule.length === 0 && po.status !== "closed" && po.status !== "cancelled"));
  const canAsk = isPm && WITH_VENDOR.includes(po.status);
  const money = (n: number) => `${currency} ${amount(n)}`;

  return (
    <div className="flex flex-col gap-3">
      {schedule.length === 0 ? (
        <p className="text-small text-text-3">
          {po.status === "closed" || po.status === "cancelled"
            ? "No payment schedule."
            : po.status === "draft"
              ? "Not set. Accounts can't be asked to approve the purchase order without it."
              : "This order was made before payment schedules. The Procurement Manager can set one, once."}
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-border rounded-sm border border-border">
          {schedule.map((p) => {
            const sent = po.status !== "draft" && po.status !== "pending_approval" && po.status !== "approved" && po.status !== "cancelled";
            return (
              <li key={p.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-cell font-medium">
                    {p.label} <span className="font-normal text-text-3 tabular-nums">{p.percent}%</span>
                  </span>
                  <span className="block text-small text-text-2">{dueText(p, service)}</span>
                  {p.paid > 0 && p.paid < p.amount && <span className="block text-xs text-text-3 tabular-nums">{money(p.paid)} paid</span>}
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-cell font-medium tabular-nums">{money(p.amount)}</span>
                  {sent && <StateChip state={partState(p, today)} />}
                  {canAsk && isDue(p, today) && leftToRequest(p) > 0 && (
                    <Button size="sm" onClick={() => setAsking(p)}>
                      <Wallet aria-hidden /> Ask for payment
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {canSet && (
        <Button size="sm" variant="secondary" className="w-fit" onClick={() => setEditing(true)}>
          <Pencil aria-hidden /> {schedule.length ? "Change the schedule" : "Set the schedule"}
        </Button>
      )}

      {listPayments && payments.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-text-2">Payments</p>
          <ul className="flex flex-col divide-y divide-border">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-cell">
                <Link href={`/admin/procurement/payments?view=all&open=${p.id}`} className="id">
                  {p.code}
                </Link>
                <span className="min-w-0 flex-1 truncate text-text-2">
                  {p.partLabel}
                  {p.currentStep ? ` · with the ${p.currentStep}` : ""}
                </span>
                <span className="tabular-nums">{money(p.amount)}</span>
                <PaymentChip status={p.status} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <ScheduleDialog
          po={po}
          schedule={schedule}
          plans={plans}
          currency={currency}
          onClose={() => setEditing(false)}
          onDone={(n) => {
            setEditing(false);
            onNotice(n);
          }}
        />
      )}
      {asking && (
        <RequestPaymentDialog
          key={asking.id}
          title={`Ask for payment: ${asking.label} of ${po.code}`}
          left={leftToRequest(asking)}
          currency={currency}
          target={{ poId: po.id, partId: asking.id }}
          onClose={() => setAsking(null)}
          onDone={(r) => {
            setAsking(null);
            onNotice(r);
          }}
        />
      )}
    </div>
  );
}

function ScheduleDialog({ po, schedule, plans, currency, onClose, onDone }: { po: PoDetail; schedule: SchedulePart[]; plans: PaymentPlan[]; currency: string; onClose: () => void; onDone: (n: Notice) => void }) {
  const { amount } = useMoney();
  const service = po.kind === "service";
  const [schema] = useState(() => poScheduleSchema(service));
  const form = useZodForm<PoScheduleValues>(schema, {
    parts: schedule.length
      ? schedule.map((p) => ({ label: p.label, percent: String(p.percent), due: p.due, days: String(p.daysAfter), date: p.dueDate ? formatDate(p.dueDate) : "" }))
      : planForKind(plans.find((p) => p.isDefault)?.parts ?? [{ label: "Full payment", percent: "100", due: "after_receipt", days: "30", date: "" }], service),
  });
  const partsError = useFieldError("parts", form.control);
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await savePaymentSchedule(po.id, v.parts);
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">How {po.code} is paid</DialogTitle>
            <DialogDescription>
              {currency} {amount(po.total)} in all. Accounts approves this with the purchase order; after that it can&apos;t change.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            {plans.length > 0 && (
              <label className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
                Start from a plan
                <select
                  value=""
                  onChange={(e) => {
                    const plan = plans.find((p) => p.id === e.target.value);
                    if (plan) form.setValue("parts", planForKind(plan.parts, service), { shouldValidate: true, shouldDirty: true });
                  }}
                  className={cn(inputClass, "h-9 w-auto cursor-pointer pr-8 font-normal")}
                >
                  <option value="">Choose…</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.isDefault ? " (default)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Controller
              control={form.control}
              name="parts"
              render={({ field }) => <PartsEditor parts={field.value} onChange={(p) => field.onChange(p)} service={service} total={po.total} currency={currency} />}
            />
            {partsError && <p className="text-xs font-medium text-danger">{partsError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Save the schedule
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
