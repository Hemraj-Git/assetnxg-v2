"use client";

import { useMoney } from "@/components/org-format";
import { useState, useTransition } from "react";
import { FormProvider, useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Send, Trash2 } from "lucide-react";
import { FormDate, FormRootError, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { ITEM_TYPE_HINT, URGENT_BASIS_LABEL, itemsTotal, type ItemDraft, type RequestKind, type UrgentBasis } from "@/lib/procurement";
import { saveRequisition } from "@/lib/requisition-actions";
import type { RequisitionDetail } from "@/lib/requisitions-server";
import { requisitionFields, type RequisitionFields } from "@/lib/schemas/requisition";
import { cn } from "cn";

const blank = (kind: RequestKind = "goods"): ItemDraft =>
  kind === "service"
    ? { description: "", specs: "", quantity: "1", unit: "job", estUnitCost: "", itemType: "service" }
    : { description: "", specs: "", quantity: "1", unit: "nos", estUnitCost: "", itemType: "consumable" };

/** Raise a requisition (FL1), or change a draft / sent-back one: what is
 *  needed, why, by when, and the items with an estimate. One React Hook
 *  Form; each field and each item shows its own problem. */
export function RequisitionDialog({
  editing,
  currency,
  onClose,
  onDone,
}: {
  editing: RequisitionDetail | null;
  currency: string;
  onClose: () => void;
  onDone: (message: string, id: string | undefined) => void;
}) {
  const { amount } = useMoney();
  const form = useZodForm<RequisitionFields>(requisitionFields, {
    kind: editing?.kind ?? "goods",
    title: editing?.title ?? "",
    justification: editing?.justification ?? "",
    neededBy: editing?.neededBy ? formatDate(editing.neededBy) : "",
    items: editing?.items.length
      ? editing.items.map((i) => ({
          description: i.description,
          specs: i.specs ?? "",
          quantity: String(i.quantity),
          unit: i.unit,
          estUnitCost: i.estUnitCost ? String(i.estUnitCost) : "",
          itemType: i.itemType,
          // Not asked for (owner, 01-12-2026); an older request keeps its room.
          roomId: i.roomId ?? undefined,
        }))
      : [blank()],
    urgent: editing?.urgent ?? false,
    urgentBasis: editing?.urgentBasis ?? "",
    urgentImpact: editing?.urgentImpact ?? "",
  });
  const { control, setValue, getValues, setError, clearErrors, handleSubmit } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const kind = useWatch({ control, name: "kind" });
  const urgent = useWatch({ control, name: "urgent" });
  const items = (useWatch({ control, name: "items" }) ?? []) as ItemDraft[];
  const total = itemsTotal(items);
  const basisError = useFieldError("urgentBasis", control);
  const itemsError = useFieldError("items", control);
  const [pending, start] = useTransition();

  // Once saved (even if a later step failed: "Saved, but…"), saving again
  // changes that requisition instead of making a second one.
  const [savedId, setSavedId] = useState<string | null>(editing?.id ?? null);
  const save = (send: boolean) =>
    handleSubmit((v) => {
      clearErrors("root.server");
      start(async () => {
        const r = await saveRequisition({
          id: savedId,
          kind: v.kind,
          title: v.title,
          justification: v.justification,
          neededBy: v.neededBy,
          items: v.items,
          urgent: v.urgent,
          urgentBasis: v.urgentBasis,
          urgentImpact: v.urgentImpact,
          send,
        });
        if (r.id) setSavedId(r.id);
        if (r.error) setError("root.server", { message: r.error });
        else onDone(r.success ?? "Saved.", r.id);
      });
    })();

  /** Switching goods ↔ service changes what the items are; keep what was typed. */
  function switchKind(k: RequestKind) {
    setValue("kind", k);
    const list = getValues("items");
    setValue(
      "items",
      list.map((it) => ({ ...blank(k), description: it.description, specs: it.specs, quantity: it.quantity, estUnitCost: it.estUnitCost })),
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{editing ? `Change ${editing.code}` : "New purchase request"}</DialogTitle>
            <DialogDescription>
              {editing?.status === "returned"
                ? "It was sent back. Make the changes asked for, then send it again."
                : "What your department needs. It goes to your head of department first; the number (REQ-…) is given when you save."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-[13px] leading-[18px] font-medium">What is it for?</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ["goods", "Goods", "Things to buy: assets (an AC, a table) or consumables (toner, diesel)."],
                    ["service", "A service", "Work by a vendor: painting, deep cleaning, a repair."],
                  ] as const
                ).map(([k, title, hint]) => (
                  <label
                    key={k}
                    className={cn("flex cursor-pointer items-start gap-2 rounded-sm border p-2.5 text-[13.5px]", kind === k ? "border-primary bg-primary/5" : "border-border hover:bg-sunken")}
                  >
                    <input type="radio" name="req-kind" checked={kind === k} onChange={() => switchKind(k)} className="mt-0.5 accent-(--color-primary)" />
                    <span>
                      <span className="font-medium">{title}</span>
                      <span className="block text-xs text-text-3">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <FormText label="Title" name="title" maxLength={160} placeholder="e.g. Two digital multimeters for the electrical lab" />
            <FormTextarea label="Why it is needed" name="justification" optional rows={2} maxLength={2000} />
            <FormDate label="Needed by" name="neededBy" optional className="sm:max-w-48" />

            <fieldset className="flex flex-col gap-2 rounded-sm border border-border p-3">
              <UrgentBox />
              {urgent && (
                <div className="flex flex-col gap-3 pl-6">
                  <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Why is it urgent?">
                    <span className="text-[13px] font-medium">Why is it urgent?</span>
                    {(Object.keys(URGENT_BASIS_LABEL) as UrgentBasis[]).map((b) => (
                      <BasisRadio key={b} value={b} />
                    ))}
                    {basisError && <p className="text-xs font-medium text-danger">{basisError}</p>}
                  </div>
                  <FormTextarea label="What happens if it isn't bought now?" name="urgentImpact" rows={2} maxLength={1000} />
                </div>
              )}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">Items</legend>
              <div className="hidden grid-cols-[1fr_1fr_72px_72px_120px_32px] gap-2 text-xs text-text-3 md:grid">
                <span>{kind === "service" ? "What needs doing" : "What is needed"}</span>
                <span>{kind === "service" ? "Details" : "Specification"}</span>
                <span>Qty</span>
                <span>Unit</span>
                <span>Est. cost each ({currency})</span>
                <span />
              </div>
              {fields.map((f, i) => (
                <ItemRow key={f.id} index={i} kind={kind} canRemove={fields.length > 1} onRemove={() => remove(i)} />
              ))}
              {itemsError && <p className="text-xs font-medium text-danger">{itemsError}</p>}
              <div className="flex items-center justify-between gap-3">
                <Button type="button" variant="secondary" size="sm" disabled={fields.length >= 50} onClick={() => append(blank(kind))}>
                  <Plus aria-hidden /> Add item
                </Button>
                <span className="text-small text-text-2 tabular-nums">
                  Estimate: {currency} {amount(total)}
                </span>
              </div>
            </fieldset>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant="secondary" onClick={() => void save(false)} loading={pending}>
              Save draft
            </Button>
            <Button type="button" onClick={() => void save(true)} loading={pending}>
              <Send aria-hidden /> Send for approval
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

function UrgentBox() {
  const { register } = useFormContext<RequisitionFields>();
  return (
    <label className="flex items-start gap-2 text-[13.5px]">
      <input type="checkbox" className="mt-0.5 accent-(--color-primary)" {...register("urgent")} />
      <span>
        <span className="font-medium">Urgent</span>
        <span className="block text-xs text-text-3">Still goes to the HOD first; then the Procurement Manager picks the vendor, without a quotation round.</span>
      </span>
    </label>
  );
}

function BasisRadio({ value }: { value: UrgentBasis }) {
  const { register } = useFormContext<RequisitionFields>();
  return (
    <label className="flex items-center gap-2 text-[13.5px]">
      <input type="radio" value={value} className="accent-(--color-primary)" {...register("urgentBasis")} />
      {URGENT_BASIS_LABEL[value]}
    </label>
  );
}

/** One item: what, details, how many, unit, estimate each; its problem under it. */
function ItemRow({ index: i, kind, canRemove, onRemove }: { index: number; kind: RequestKind; canRemove: boolean; onRemove: () => void }) {
  const { register } = useFormContext<RequisitionFields>();
  const descriptionError = useFieldError(`items.${i}.description`);
  const quantityError = useFieldError(`items.${i}.quantity`);
  const costError = useFieldError(`items.${i}.estUnitCost`);
  const shown = descriptionError ?? quantityError ?? costError;
  return (
    <div className="grid grid-cols-2 gap-2 rounded-sm border border-border p-2 md:grid-cols-[1fr_1fr_72px_72px_120px_32px] md:border-0 md:p-0">
      <input aria-label={`Item ${i + 1}: what is needed`} aria-invalid={descriptionError ? true : undefined} className={cn(inputClass, "col-span-2 md:col-span-1")} maxLength={300} {...register(`items.${i}.description`)} />
      <input
        aria-label={`Item ${i + 1}: specification`}
        className={cn(inputClass, "col-span-2 md:col-span-1")}
        maxLength={1000}
        placeholder={kind === "service" ? "e.g. Seminar hall, both walls" : "Make, model, size"}
        {...register(`items.${i}.specs`)}
      />
      <input aria-label={`Item ${i + 1}: quantity`} inputMode="decimal" aria-invalid={quantityError ? true : undefined} className={inputClass} {...register(`items.${i}.quantity`)} />
      <input aria-label={`Item ${i + 1}: unit`} className={inputClass} maxLength={20} {...register(`items.${i}.unit`)} />
      <input
        aria-label={`Item ${i + 1}: estimated cost each`}
        inputMode="decimal"
        aria-invalid={costError ? true : undefined}
        className={cn(inputClass, "tabular-nums")}
        placeholder="0"
        {...register(`items.${i}.estUnitCost`)}
      />
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove item ${i + 1}`} disabled={!canRemove} onClick={onRemove}>
        <Trash2 aria-hidden />
      </Button>
      {kind === "goods" ? (
        <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]" role="radiogroup" aria-label={`Item ${i + 1}: asset or consumable`}>
          {(["asset", "consumable"] as const).map((t) => (
            <label key={t} className="flex items-center gap-1.5" title={ITEM_TYPE_HINT[t]}>
              <input type="radio" value={t} className="accent-(--color-primary)" {...register(`items.${i}.itemType`)} />
              {t === "asset" ? "Asset (installed and tracked)" : "Consumable (used up)"}
            </label>
          ))}
        </div>
      ) : null}
      {shown && (
        <p className="col-span-full text-xs font-medium text-danger">
          Item {i + 1}: {shown}
        </p>
      )}
    </div>
  );
}
