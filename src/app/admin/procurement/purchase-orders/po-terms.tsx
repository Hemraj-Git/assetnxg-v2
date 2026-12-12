"use client";

import { FormProvider, useWatch } from "react-hook-form";
import { FormRootError, FormSelect, FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { poTermsSchema, type PoTermsValues } from "@/lib/schemas/procurement-forms";
import { useState, useTransition } from "react";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { poPaymentTermsText, scheduleTermsText, type SchedulePart } from "@/lib/payments";
import { updatePoTerms } from "@/lib/po-actions";
import {
  CHECK_HEADING_LABEL,
  DELIVERY_METHODS,
  DELIVERY_METHOD_LABEL,
  PAYMENT_MODES,
  PAYMENT_MODE_LABEL,
  type CheckHeading,
  type PoCheck,
  type TermSection,
} from "@/lib/procurement";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

/** The client's templates and checklist items (Procurement → PO terms). */
export type PoTermChoices = {
  templates: { id: string; section: TermSection; name: string; body: string; isDefault: boolean }[];
  checks: { kind: "goods" | "service"; heading: CheckHeading; label: string }[];
};

/** Delivery terms, payment terms and mode, delivery method and what the
 *  vendor must provide, as on the SoMS PO (owner, 28-11-2026). The
 *  Procurement Manager changes them while the PO is a draft. */
export function PoTerms({
  po,
  schedule,
  canChange,
  choices,
  onNotice,
}: {
  po: PoDetail;
  /** The payment schedule, so the payment terms can be written from it. */
  schedule: SchedulePart[];
  canChange: boolean;
  choices: PoTermChoices;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState(false);
  // Owner, 10-12-2026: the schedule decides the payment terms (they can't
  // contradict it); other payment notes follow.
  const paymentTerms = poPaymentTermsText({ ...po, schedule, service: po.kind === "service" });
  const groups = (["delivery", "service", "invoice"] as CheckHeading[]).map((h) => ({ h, items: po.checklist.filter((c) => c.heading === h) })).filter((g) => g.items.length);

  return (
    <div className="flex flex-col gap-3 text-small">
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="text-text-3">Delivery method</dt>
        <dd>{po.deliveryMethod ? DELIVERY_METHOD_LABEL[po.deliveryMethod] : "—"}</dd>
        <dt className="text-text-3">Payment mode</dt>
        <dd>{po.paymentMode ? PAYMENT_MODE_LABEL[po.paymentMode] : "—"}</dd>
      </dl>
      {[
        ["Delivery terms", po.deliveryTerms],
        ["Payment terms", paymentTerms],
      ].map(([title, body]) => (
        <div key={title}>
          <p className="font-medium text-text">{title}</p>
          <p className="whitespace-pre-line text-text-2">{body || "—"}</p>
          {title === "Payment terms" && po.status === "draft" && (
            <p className="mt-0.5 text-xs text-text-3">Written from the payment schedule. Change the schedule to change them.</p>
          )}
        </div>
      ))}
      {po.quotationTerms && (
        <div>
          <p className="font-medium text-text">What the vendor quoted{po.quotationCode ? ` (${po.quotationCode})` : ""}</p>
          <p className="whitespace-pre-line text-text-2">{po.quotationTerms}</p>
        </div>
      )}
      {groups.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="font-medium text-text">The vendor must provide</p>
          {groups.map((g) => (
            <p key={g.h} className="text-text-2">
              <span className="text-text-3">{CHECK_HEADING_LABEL[g.h]}:</span> {g.items.map((i) => i.label).join(", ")}
            </p>
          ))}
        </div>
      )}
      {canChange && (
        <Button size="sm" variant="secondary" className="w-fit" onClick={() => setEditing(true)}>
          <Pencil aria-hidden /> Change terms
        </Button>
      )}
      {editing && (
        <TermsDialog
          po={po}
          schedule={schedule}
          choices={choices}
          onClose={() => setEditing(false)}
          onDone={(n) => {
            setEditing(false);
            onNotice(n);
          }}
        />
      )}
    </div>
  );
}

function TermsDialog({
  po,
  schedule,
  choices,
  onClose,
  onDone,
}: {
  po: PoDetail;
  schedule: SchedulePart[];
  choices: PoTermChoices;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const options = choices.checks.filter((c) => c.kind === po.kind);
  // Items ticked on this PO that are no longer on the list stay offered.
  const all: PoCheck[] = [...options.map((c) => ({ heading: c.heading, label: c.label })), ...po.checklist.filter((c) => !options.some((o) => o.label === c.label && o.heading === c.heading))];
  const key = (c: PoCheck) => `${c.heading}|${c.label}`;
  const form = useZodForm<PoTermsValues>(poTermsSchema, {
    deliveryTerms: po.deliveryTerms ?? "",
    paymentNotes: po.paymentNotes ?? "",
    paymentMode: po.paymentMode ?? "",
    deliveryMethod: po.deliveryMethod ?? "",
    ticked: po.checklist.map(key),
  });
  const ticked = new Set(useWatch({ control: form.control, name: "ticked" }) ?? []);
  const [pending, start] = useTransition();
  const deliveryTemplates = choices.templates.filter((t) => t.section === "delivery");
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await updatePoTerms({
        poId: po.id,
        deliveryTerms: v.deliveryTerms,
        paymentNotes: v.paymentNotes,
        paymentMode: v.paymentMode,
        deliveryMethod: v.deliveryMethod,
        checklist: all.filter((c) => v.ticked.includes(key(c))),
      });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  const toggle = (k: string, on: boolean) => {
    const now = new Set(form.getValues("ticked"));
    if (on) now.add(k);
    else now.delete(k);
    form.setValue("ticked", [...now]);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">Terms for {po.code}</DialogTitle>
            <DialogDescription>Start from a template and change it for this order only. The templates are kept under Procurement → PO terms.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormSelect label="Delivery method" name="deliveryMethod" options={[{ value: "", label: "Not set" }, ...DELIVERY_METHODS.map((m) => ({ value: m, label: DELIVERY_METHOD_LABEL[m] }))]} />
              <FormSelect label="Payment mode" name="paymentMode" options={[{ value: "", label: "Not set" }, ...PAYMENT_MODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))]} />
            </div>
            <div className="flex flex-col gap-1.5">
              {deliveryTemplates.length > 0 && (
                <select
                  aria-label="Use a template for delivery terms"
                  value=""
                  onChange={(e) => {
                    const t = deliveryTemplates.find((x) => x.id === e.target.value);
                    if (t) form.setValue("deliveryTerms", t.body, { shouldValidate: true, shouldDirty: true });
                  }}
                  className={cn(inputClass, "h-8 w-auto self-end text-[13px]")}
                >
                  <option value="">Use a template…</option>
                  {deliveryTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.isDefault ? " (default)" : ""}
                    </option>
                  ))}
                </select>
              )}
              <FormTextarea label="Delivery terms" name="deliveryTerms" rows={3} maxLength={4000} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">Payment terms</span>
              <p className="rounded-sm border border-border bg-sunken px-2.5 py-2 text-small text-text-2">
                {scheduleTermsText(schedule, po.kind === "service") || "Set the payment schedule first: the terms are written from it."}
              </p>
              <span className="text-xs text-text-3">Written from the payment schedule, so they always match it.</span>
            </div>
            <FormTextarea label="Other payment notes" name="paymentNotes" optional rows={2} maxLength={2000} placeholder="e.g. Invoice in duplicate with the GSTIN; TDS deducted as applicable" />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">The vendor must provide</legend>
              {all.length === 0 && <p className="text-small text-text-3">No checklist items yet. Add them under Procurement → PO terms.</p>}
              {(["delivery", "service", "invoice"] as CheckHeading[]).map((h) => {
                const items = all.filter((c) => c.heading === h);
                if (!items.length) return null;
                return (
                  <div key={h} className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-text-3 uppercase">{CHECK_HEADING_LABEL[h]}</span>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {items.map((c) => (
                        <label key={key(c)} className="flex items-center gap-2 text-[13.5px]">
                          <input type="checkbox" checked={ticked.has(key(c))} onChange={(e) => toggle(key(c), e.target.checked)} className="accent-(--color-primary)" />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </fieldset>
            <p className="text-xs text-text-3">The terms and conditions, delivery address and date are changed with “Change”.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              <Check aria-hidden /> Save terms
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
