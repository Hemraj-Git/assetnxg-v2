"use client";

import { useState, useTransition } from "react";
import { Check, ListOrdered, Pencil, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, SelectField, inputClass } from "@/components/ui/field";
import { scheduleTermsText, termsMissSchedule, type SchedulePart } from "@/lib/payments";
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
  // The terms text and the schedule are set apart; say so when they differ,
  // so the PO doesn't contradict itself (audit L16, 08-12-2026).
  const mismatch = termsMissSchedule(po.paymentTerms, schedule);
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
        ["Payment terms", po.paymentTerms],
      ].map(([title, body]) => (
        <div key={title}>
          <p className="font-medium text-text">{title}</p>
          <p className="whitespace-pre-line text-text-2">{body || "—"}</p>
          {title === "Payment terms" && mismatch && (
            <p className="mt-1 flex items-start gap-1.5 font-medium text-warning-ink">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                These don&apos;t match the payment schedule ({schedule.map((p) => `${Math.round(p.percent * 100) / 100}%`).join(" · ")}).
                {canChange ? " Use Change terms → Write from the payment schedule." : ""}
              </span>
            </p>
          )}
        </div>
      ))}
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
  const [delivery, setDelivery] = useState(po.deliveryTerms ?? "");
  const [payment, setPayment] = useState(po.paymentTerms ?? "");
  const [mode, setMode] = useState<string>(po.paymentMode ?? "");
  const [method, setMethod] = useState<string>(po.deliveryMethod ?? "");
  const options = choices.checks.filter((c) => c.kind === po.kind);
  // Items ticked on this PO that are no longer on the list stay offered.
  const all: PoCheck[] = [...options.map((c) => ({ heading: c.heading, label: c.label })), ...po.checklist.filter((c) => !options.some((o) => o.label === c.label && o.heading === c.heading))];
  const key = (c: PoCheck) => `${c.heading}|${c.label}`;
  const [ticked, setTicked] = useState<Set<string>>(new Set(po.checklist.map(key)));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const Section = ({ section, value, onChange, label }: { section: TermSection; value: string; onChange: (v: string) => void; label: string }) => {
    const list = choices.templates.filter((t) => t.section === section);
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label htmlFor={`pt-${section}`} className="text-[13px] font-medium">
            {label}
          </label>
          {list.length > 0 && (
            <select
              aria-label={`Use a template for ${label.toLowerCase()}`}
              value=""
              onChange={(e) => {
                const t = list.find((x) => x.id === e.target.value);
                if (t) onChange(t.body);
              }}
              className={cn(inputClass, "h-8 w-auto text-[13px]")}
            >
              <option value="">Use a template…</option>
              {list.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.isDefault ? " (default)" : ""}
                </option>
              ))}
            </select>
          )}
        </div>
        <textarea id={`pt-${section}`} rows={3} maxLength={4000} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">Terms for {po.code}</DialogTitle>
          <DialogDescription>Start from a template and change it for this order only. The templates are kept under Procurement → PO terms.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Delivery method"
              name="pt-method"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              options={[{ value: "", label: "Not set" }, ...DELIVERY_METHODS.map((m) => ({ value: m, label: DELIVERY_METHOD_LABEL[m] }))]}
            />
            <SelectField
              label="Payment mode"
              name="pt-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              options={[{ value: "", label: "Not set" }, ...PAYMENT_MODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))]}
            />
          </div>
          {Section({ section: "delivery", value: delivery, onChange: setDelivery, label: "Delivery terms" })}
          <div className="flex flex-col gap-1.5">
            {Section({ section: "payment", value: payment, onChange: setPayment, label: "Payment terms" })}
            {schedule.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setPayment(scheduleTermsText(schedule, po.kind === "service"))}>
                  <ListOrdered aria-hidden /> Write from the payment schedule
                </Button>
                {termsMissSchedule(payment, schedule) && <span className="text-xs font-medium text-warning-ink">Doesn&apos;t match the payment schedule.</span>}
              </div>
            )}
          </div>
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
                        <input
                          type="checkbox"
                          checked={ticked.has(key(c))}
                          onChange={(e) =>
                            setTicked((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.add(key(c));
                              else n.delete(key(c));
                              return n;
                            })
                          }
                          className="accent-(--color-primary)"
                        />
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
          <Button
            type="button"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await updatePoTerms({
                  poId: po.id,
                  deliveryTerms: delivery,
                  paymentTerms: payment,
                  paymentMode: mode,
                  deliveryMethod: method,
                  checklist: all.filter((c) => ticked.has(key(c))),
                });
                if (r.error) setError(r.error);
                else onDone(r);
              })
            }
          >
            <Check aria-hidden /> Save terms
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
