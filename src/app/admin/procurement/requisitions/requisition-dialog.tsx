"use client";

import { useState, useTransition } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField, inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { itemProblem, itemsTotal, type ItemDraft } from "@/lib/procurement";
import { saveRequisition } from "@/lib/requisition-actions";
import type { RequisitionDetail } from "@/lib/requisitions-server";
import { cn } from "cn";

const blank = (): ItemDraft => ({ description: "", specs: "", quantity: "1", unit: "nos", estUnitCost: "" });

/** Raise a requisition (FL1), or change a draft / sent-back one: what is
 *  needed, why, by when, and the items with an estimate. */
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
        }))
      : [blank()],
  );
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();

  const set = (index: number, patch: Partial<ItemDraft>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const total = itemsTotal(items);

  const save = (send: boolean) => {
    setTried(true);
    start(async () => {
      const r = await saveRequisition({ id: editing?.id ?? null, title, justification, neededBy, items, send });
      if (r.error) setError(r.error);
      else onDone(r.success ?? "Saved.", r.id);
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card">{editing ? `Change ${editing.code}` : "New requisition"}</DialogTitle>
          <DialogDescription>
            {editing?.status === "returned"
              ? "It was sent back. Make the changes asked for, then send it again."
              : "What your department needs. It goes to your head of department first; the number (REQ-…) is given when you save."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <TextField label="Title" name="req-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Two digital multimeters for the electrical lab" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="req-why" className="text-[13px] leading-[18px] font-medium">
              Why it is needed <span className="text-xs font-normal text-text-3">(optional)</span>
            </label>
            <textarea id="req-why" rows={2} maxLength={2000} value={justification} onChange={(e) => setJustification(e.target.value)} className={cn(inputClass, "h-auto min-h-16 py-2")} />
          </div>
          <TextField label="Needed by" name="req-needed" optional value={neededBy} onChange={(e) => setNeededBy(e.target.value)} placeholder="DD-MM-YYYY" className="sm:max-w-48" />

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[13px] font-medium">Items</legend>
            <div className="hidden grid-cols-[1fr_1fr_72px_72px_120px_32px] gap-2 text-xs text-text-3 md:grid">
              <span>What is needed</span>
              <span>Specification</span>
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
                  {problem && <p className="col-span-full text-xs font-medium text-danger">Item {i + 1}: {problem}</p>}
                </div>
              );
            })}
            <div className="flex items-center justify-between gap-3">
              <Button type="button" variant="secondary" size="sm" disabled={items.length >= 50} onClick={() => setItems((l) => [...l, blank()])}>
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
