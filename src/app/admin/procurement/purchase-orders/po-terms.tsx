"use client";

import { useState, useTransition } from "react";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, SelectField, inputClass } from "@/components/ui/field";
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
  const [delivery, setDelivery] = useState(po.deliveryTerms ?? "");
  const [paymentNotes, setPaymentNotes] = useState(po.paymentNotes ?? "");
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
            <span className="text-[13px] font-medium">Payment terms</span>
            <p className="rounded-sm border border-border bg-sunken px-2.5 py-2 text-small text-text-2">
              {scheduleTermsText(schedule, po.kind === "service") || "Set the payment schedule first: the terms are written from it."}
            </p>
            <span className="text-xs text-text-3">Written from the payment schedule, so they always match it.</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pt-pay-notes" className="text-[13px] font-medium">
              Other payment notes <span className="text-xs font-normal text-text-3">(optional)</span>
            </label>
            <textarea
              id="pt-pay-notes"
              rows={2}
              maxLength={2000}
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              placeholder="e.g. Invoice in duplicate with the GSTIN; TDS deducted as applicable"
              className={cn(inputClass, "h-auto py-2")}
            />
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
                  paymentNotes,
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
