"use client";

import { useState, useTransition } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateField } from "@/components/ui/date-field";
import { FormMessage, TextField, inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { ITEM_TYPE_HINT, URGENT_BASIS_LABEL, itemProblem, itemsTotal, type ItemDraft, type RequestKind, type UrgentBasis } from "@/lib/procurement";
import { saveRequisition } from "@/lib/requisition-actions";
import type { RequisitionDetail } from "@/lib/requisitions-server";
import { cn } from "cn";

const blank = (kind: RequestKind = "goods"): ItemDraft =>
  kind === "service"
    ? { description: "", specs: "", quantity: "1", unit: "job", estUnitCost: "", itemType: "service", roomId: "" }
    : { description: "", specs: "", quantity: "1", unit: "nos", estUnitCost: "", itemType: "consumable" };

/** Rooms, for where a service is done. */
export type RoomChoice = { id: string; label: string };

/** Raise a requisition (FL1), or change a draft / sent-back one: what is
 *  needed, why, by when, and the items with an estimate. */
export function RequisitionDialog({
  editing,
  currency,
  onClose,
  onDone,
  rooms = [],
}: {
  editing: RequisitionDetail | null;
  currency: string;
  onClose: () => void;
  onDone: (message: string, id: string | undefined) => void;
  /** Rooms, for where a service is done. */
  rooms?: RoomChoice[];
}) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [justification, setJustification] = useState(editing?.justification ?? "");
  const [neededBy, setNeededBy] = useState(editing?.neededBy ? formatDate(editing.neededBy) : "");
  const [items, setItems] = useState<ItemDraft[]>(
    editing?.items.length
      ? editing.items.map((i) => ({
          description: i.description,
          specs: i.specs ?? "",
          quantity: String(i.quantity),
          unit: i.unit,
          estUnitCost: i.estUnitCost ? String(i.estUnitCost) : "",
          itemType: i.itemType,
          roomId: i.roomId ?? "",
        }))
      : [blank()],
  );
  const [kind, setKind] = useState<RequestKind>(editing?.kind ?? "goods");
  const [urgent, setUrgent] = useState(editing?.urgent ?? false);
  const [basis, setBasis] = useState<UrgentBasis | "">(editing?.urgentBasis ?? "");
  const [impact, setImpact] = useState(editing?.urgentImpact ?? "");
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();

  const set = (index: number, patch: Partial<ItemDraft>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const total = itemsTotal(items);

  // Once saved (even if a later step failed: "Saved, but…"), saving again
  // changes that requisition instead of making a second one.
  const [savedId, setSavedId] = useState<string | null>(editing?.id ?? null);
  const save = (send: boolean) => {
    setTried(true);
    start(async () => {
      const r = await saveRequisition({ id: savedId, kind, title, justification, neededBy, items, urgent, urgentBasis: basis, urgentImpact: impact, send });
      if (r.id) setSavedId(r.id);
      if (r.error) setError(r.error);
      else onDone(r.success ?? "Saved.", r.id);
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">{editing ? `Change ${editing.code}` : "New requisition"}</DialogTitle>
          <DialogDescription>
            {editing?.status === "returned"
              ? "It was sent back. Make the changes asked for, then send it again."
              : "What your department needs. It goes to your head of department first; the number (REQ-…) is given when you save."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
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
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-sm border p-2.5 text-[13.5px]",
                    kind === k ? "border-primary bg-primary/5" : "border-border hover:bg-sunken",
                  )}
                >
                  <input
                    type="radio"
                    name="req-kind"
                    checked={kind === k}
                    onChange={() => {
                      setKind(k);
                      // Switching changes what the items are; start them again if they're empty.
                      setItems((list) => list.map((it) => ({ ...blank(k), description: it.description, specs: it.specs, quantity: it.quantity, estUnitCost: it.estUnitCost })));
                    }}
                    className="mt-0.5 accent-(--color-primary)"
                  />
                  <span>
                    <span className="font-medium">{title}</span>
                    <span className="block text-xs text-text-3">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <TextField label="Title" name="req-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Two digital multimeters for the electrical lab" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="req-why" className="text-[13px] leading-[18px] font-medium">
              Why it is needed <span className="text-xs font-normal text-text-3">(optional)</span>
            </label>
            <textarea id="req-why" rows={2} maxLength={2000} value={justification} onChange={(e) => setJustification(e.target.value)} className={cn(inputClass, "h-auto min-h-16 py-2")} />
          </div>
          <DateField label="Needed by" name="req-needed" optional value={neededBy} onChange={setNeededBy} className="sm:max-w-48" />

          <fieldset className="flex flex-col gap-2 rounded-sm border border-border p-3">
            <label className="flex items-start gap-2 text-[13.5px]">
              <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="mt-0.5 accent-(--color-primary)" />
              <span>
                <span className="font-medium">Urgent</span>
                <span className="block text-xs text-text-3">Still goes to the HOD first; then the Procurement Manager picks the vendor, without a quotation round.</span>
              </span>
            </label>
            {urgent && (
              <div className="flex flex-col gap-3 pl-6">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium">Why is it urgent?</span>
                  {(Object.keys(URGENT_BASIS_LABEL) as UrgentBasis[]).map((b) => (
                    <label key={b} className="flex items-center gap-2 text-[13.5px]">
                      <input type="radio" name="req-basis" checked={basis === b} onChange={() => setBasis(b)} className="accent-(--color-primary)" />
                      {URGENT_BASIS_LABEL[b]}
                    </label>
                  ))}
                  {tried && !basis && <p className="text-xs font-medium text-danger">Choose why it is urgent.</p>}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="req-impact" className="text-[13px] font-medium">
                    What happens if it isn&apos;t bought now?
                  </label>
                  <textarea id="req-impact" rows={2} maxLength={1000} value={impact} onChange={(e) => setImpact(e.target.value)} aria-invalid={tried && !impact.trim() ? true : undefined} className={cn(inputClass, "h-auto min-h-14 py-2")} />
                </div>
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
            {items.map((it, i) => {
              const problem = tried ? itemProblem(it) : null;
              return (
                <div key={i} className="grid grid-cols-2 gap-2 rounded-sm border border-border p-2 md:grid-cols-[1fr_1fr_72px_72px_120px_32px] md:border-0 md:p-0">
                  <input aria-label={`Item ${i + 1}: what is needed`} aria-invalid={problem ? true : undefined} className={cn(inputClass, "col-span-2 md:col-span-1")} value={it.description} maxLength={300} onChange={(e) => set(i, { description: e.target.value })} />
                  <input aria-label={`Item ${i + 1}: specification`} className={cn(inputClass, "col-span-2 md:col-span-1")} value={it.specs} maxLength={1000} onChange={(e) => set(i, { specs: e.target.value })} placeholder="Make, model, size" />
                  <input aria-label={`Item ${i + 1}: quantity`} inputMode="decimal" className={inputClass} value={it.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
                  <input aria-label={`Item ${i + 1}: unit`} className={inputClass} value={it.unit} maxLength={20} onChange={(e) => set(i, { unit: e.target.value })} />
                  <input aria-label={`Item ${i + 1}: estimated cost each`} inputMode="decimal" className={cn(inputClass, "tabular-nums")} value={it.estUnitCost} onChange={(e) => set(i, { estUnitCost: e.target.value })} placeholder="0" />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove item ${i + 1}`} disabled={items.length === 1} onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>
                    <Trash2 aria-hidden />
                  </Button>
                  {kind === "goods" ? (
                    <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]" role="radiogroup" aria-label={`Item ${i + 1}: asset or consumable`}>
                      {(["asset", "consumable"] as const).map((t) => (
                        <label key={t} className="flex items-center gap-1.5" title={ITEM_TYPE_HINT[t]}>
                          <input type="radio" name={`req-type-${i}`} checked={(it.itemType ?? "consumable") === t} onChange={() => set(i, { itemType: t })} className="accent-(--color-primary)" />
                          {t === "asset" ? "Asset (installed and tracked)" : "Consumable (used up)"}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <label className="col-span-full flex items-center gap-2 text-[13px]">
                      <span className="text-text-2">Where</span>
                      <select value={it.roomId ?? ""} onChange={(e) => set(i, { roomId: e.target.value })} className={cn(inputClass, "h-8 flex-1")}>
                        <option value="">Not a particular room</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {problem && <p className="col-span-full text-xs font-medium text-danger">Item {i + 1}: {problem}</p>}
                </div>
              );
            })}
            <div className="flex items-center justify-between gap-3">
              <Button type="button" variant="secondary" size="sm" disabled={items.length >= 50} onClick={() => setItems((l) => [...l, blank(kind)])}>
                <Plus aria-hidden /> Add item
              </Button>
              <span className="text-small text-text-2 tabular-nums">
                Estimate: {currency} {formatAmount(total)}
              </span>
            </div>
          </fieldset>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" variant="secondary" onClick={() => save(false)} loading={pending}>
            Save draft
          </Button>
          <Button type="button" onClick={() => save(true)} loading={pending}>
            <Send aria-hidden /> Send for approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
