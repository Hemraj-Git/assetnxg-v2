"use client";

import { Controller, FormProvider } from "react-hook-form";
import { FormCheckbox, FormRootError, FormText, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { paymentPlanSchema, type PaymentPlanValues } from "@/lib/schemas/payment";
import { useState, useTransition } from "react";
import { CircleCheck, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Panel } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { savePaymentPlan } from "@/lib/payment-actions";
import { dueText, type PartDraft } from "@/lib/payments";
import { cn } from "cn";
import { PartsEditor } from "../parts-editor";

type Notice = { error: string | null; success: string | null };
export type PlanRow = { id: string; name: string; parts: PartDraft[]; isDefault: boolean; active: boolean };

/** The payment plans a purchase order's schedule can start from (owner,
 *  01-12-2026). The Procurement Manager or an Admin changes them. */
export function PaymentPlans({ plans, canEdit, onNotice }: { plans: PlanRow[]; canEdit: boolean; onNotice: (n: Notice) => void }) {
  const [editing, setEditing] = useState<{ plan: PlanRow | null } | null>(null);
  return (
    <Panel
      title="Payment plans"
      action={
        canEdit ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing({ plan: null })}>
            <Plus aria-hidden /> Add
          </Button>
        ) : undefined
      }
    >
      {plans.length === 0 ? (
        <p className="text-small text-text-3">None yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {plans.map((p) => (
            <li key={p.id} className={cn("flex flex-col gap-1 py-2 first:pt-0", !p.active && "opacity-60")}>
              <span className="flex items-center gap-2">
                <span className="flex-1 font-medium">{p.name}</span>
                {p.isDefault && (
                  <StatusChip tone="success" icon={CircleCheck}>
                    Default
                  </StatusChip>
                )}
                {!p.active && <span className="text-xs text-text-3">Not used</span>}
                {canEdit && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Change ${p.name}`} onClick={() => setEditing({ plan: p })}>
                    <Pencil aria-hidden />
                  </Button>
                )}
              </span>
              <span className="text-small text-text-2">
                {p.parts.map((x) => `${x.percent}% ${x.label}: ${dueText({ due: x.due, daysAfter: Number(x.days) || 0, dueDate: null }).toLowerCase()}`).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <PlanDialog
          plan={editing.plan}
          onClose={() => setEditing(null)}
          onDone={(n) => {
            setEditing(null);
            onNotice(n);
          }}
        />
      )}
    </Panel>
  );
}

function PlanDialog({ plan, onClose, onDone }: { plan: PlanRow | null; onClose: () => void; onDone: (n: Notice) => void }) {
  const form = useZodForm<PaymentPlanValues>(paymentPlanSchema, {
    name: plan?.name ?? "",
    parts: plan?.parts.length ? plan.parts : [{ label: "Full payment", percent: "100", due: "after_receipt", days: "30", date: "" }],
    isDefault: plan?.isDefault ?? false,
    active: plan?.active ?? true,
  });
  const partsError = useFieldError("parts", form.control);
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await savePaymentPlan({ id: plan?.id ?? null, name: v.name, parts: v.parts, isDefault: v.isDefault, active: v.active });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{plan ? `Change ${plan.name}` : "Add a payment plan"}</DialogTitle>
            <DialogDescription>A purchase order can start from it; the Procurement Manager can still change the schedule on each order.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <FormText label="Name" name="name" maxLength={80} placeholder="e.g. 50% advance, 50% after receipt" />
            <Controller control={form.control} name="parts" render={({ field }) => <PartsEditor parts={field.value} onChange={(p) => field.onChange(p)} />} />
            {partsError && <p className="text-xs font-medium text-danger">{partsError}</p>}
            <FormCheckbox name="isDefault" label="Use it on new purchase orders (the default)" />
            <FormCheckbox name="active" label="In use (untick to stop offering it)" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Save the plan
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
