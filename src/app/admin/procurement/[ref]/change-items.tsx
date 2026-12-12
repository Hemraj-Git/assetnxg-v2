"use client";

import { useMoney } from "@/components/org-format";
import { useState, useTransition } from "react";
import { FormProvider, useFormContext, useWatch } from "react-hook-form";
import { Check, Pencil, RotateCcw } from "lucide-react";
import { FormText, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { ITEM_TYPE_LABEL } from "@/lib/procurement";
import { amendNeedAndApprove } from "@/lib/requisition-actions";
import { itemChange, type ItemDraftEdit as Draft } from "@/lib/purchase-file";
import type { RequisitionItem } from "@/lib/requisitions-server";
import { needChangeSchema, type NeedChangeValues } from "@/lib/schemas/procurement-forms";
import { cn } from "cn";
import { Decide, type Decision } from "./decide";

type Notice = { error: string | null; success: string | null };

/** The HOD's turn at the need (owner, 10-12-2026): approve as it is, or
 *  change a quantity, description or specification first, with a reason. */
export function NeedDecision({
  approvalId,
  items,
  requesterName,
  justification,
  currency,
  sendBackHint,
  busy,
  onDecide,
  onNotice,
}: {
  approvalId: string;
  items: RequisitionItem[];
  requesterName: string;
  justification: string | null;
  currency: string;
  sendBackHint: string;
  busy: boolean;
  onDecide: (d: Decision, remarks: string) => void;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <Decide
        busy={busy}
        intro={`${requesterName} asks for ${items.length} item${items.length === 1 ? "" : "s"}${justification ? `: “${justification}”` : "."}`}
        sendBackLabel={`Send back to ${requesterName}`}
        sendBackHint={sendBackHint}
        extra={
          <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Change items
          </Button>
        }
        onDecide={onDecide}
      />
    );
  }
  return <ChangeItems approvalId={approvalId} items={items} requesterName={requesterName} currency={currency} onCancel={() => setEditing(false)} onNotice={onNotice} />;
}

/** Change a quantity, description or specification, with a reason, then approve. */
function ChangeItems({
  approvalId,
  items,
  requesterName,
  currency,
  onCancel,
  onNotice,
}: {
  approvalId: string;
  items: RequisitionItem[];
  requesterName: string;
  currency: string;
  onCancel: () => void;
  onNotice: (n: Notice) => void;
}) {
  const { amount } = useMoney();
  const form = useZodForm<NeedChangeValues>(needChangeSchema(items, requesterName), {
    drafts: items.map((i) => ({ quantity: String(i.quantity), description: i.description, specs: i.specs ?? "" })),
    reason: "",
  });
  const drafts = (useWatch({ control: form.control, name: "drafts" }) ?? []) as Draft[];
  const [pending, start] = useTransition();
  const changes = items.flatMap((i, n) => {
    const c = drafts[n] ? itemChange(i, drafts[n]) : null;
    return c ? [c] : [];
  });
  const count = changes.reduce((n, c) => n + Object.keys(c).length - 1, 0);
  const before = items.reduce((n, i) => n + i.quantity * i.estUnitCost, 0);
  const after = items.reduce((n, i, k) => n + (Number(drafts[k]?.quantity) || 0) * i.estUnitCost, 0);
  const approve = form.handleSubmit((v) => {
    const edits = items.flatMap((i, n) => {
      const c = itemChange(i, v.drafts[n]);
      return c ? [c] : [];
    });
    start(async () => onNotice(await amendNeedAndApprove(approvalId, edits, v.reason)));
  });

  return (
    <FormProvider {...form}>
      <div className="flex flex-col gap-3">
        <p className="text-cell text-text-2">Change a quantity, description or specification, then approve. To add or remove an item, send it back to {requesterName}.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-cell">
            <thead className="text-left text-xs text-text-3">
              <tr>
                <th className="pb-1 font-normal">What is needed</th>
                <th className="pb-1 font-normal">Specification</th>
                <th className="pb-1 font-normal">Kind</th>
                <th className="w-28 pb-1 font-normal">Quantity</th>
                <th className="pb-1 text-right font-normal">Estimate ({currency})</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i, n) => (
                <ItemRow key={i.id} item={i} index={n} draft={drafts[n]} />
              ))}
              <tr className="border-t border-border">
                <td colSpan={4} className="py-2 font-semibold">
                  Estimate
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  {amount(after)}
                  {after !== before && <span className="ml-1.5 font-normal text-text-3 line-through">{amount(before)}</span>}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <FormText
            name="reason"
            label={`Why the changes? ${count ? `(needed: you changed ${count} thing${count === 1 ? "" : "s"})` : "(change something first)"}`}
            maxLength={1000}
            className="flex-[1_1_420px]"
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" disabled={pending} onClick={onCancel}>
              <RotateCcw aria-hidden /> Undo my changes
            </Button>
            <Button loading={pending} disabled={pending || count === 0} onClick={() => void approve()}>
              <Check aria-hidden /> Approve with these changes
            </Button>
          </div>
        </div>
        <p className="text-small text-text-3">It goes straight on to procurement. {requesterName} is told, and the history keeps each old and new value with your reason.</p>
      </div>
    </FormProvider>
  );
}

function ItemRow({ item: i, index, draft }: { item: RequisitionItem; index: number; draft: Draft | undefined }) {
  const { amount } = useMoney();
  const { register } = useFormContext<NeedChangeValues>();
  const problem = useFieldError(`drafts.${index}.quantity`);
  const c = draft ? itemChange(i, draft) : null;
  const field = (has: boolean) => cn(inputClass, has && "border-warning bg-warning-tint/40");
  return (
    <tr className="border-t border-border align-top">
      <td className="py-2 pr-2">
        <input aria-label={`Item ${i.lineNo}: what is needed`} maxLength={300} className={field(Boolean(c?.description))} {...register(`drafts.${index}.description`)} />
        {c?.description !== undefined && <span className="mt-0.5 block text-xs text-warning-ink">was: {i.description}</span>}
      </td>
      <td className="py-2 pr-2">
        <input aria-label={`Item ${i.lineNo}: specification`} maxLength={1000} className={field(c?.specs !== undefined)} {...register(`drafts.${index}.specs`)} />
        {c?.specs !== undefined && <span className="mt-0.5 block text-xs text-warning-ink">was: {i.specs || "—"}</span>}
      </td>
      <td className="py-2 pr-2 text-text-2">{ITEM_TYPE_LABEL[i.itemType]}</td>
      <td className="py-2 pr-2">
        <input
          aria-label={`Item ${i.lineNo}: quantity (${i.unit})`}
          inputMode="decimal"
          aria-invalid={problem ? true : undefined}
          className={cn(field(c?.quantity !== undefined), "text-right tabular-nums")}
          {...register(`drafts.${index}.quantity`, { deps: [`drafts.${index}.description`] })}
        />
        {c?.quantity !== undefined && <span className="mt-0.5 block text-right text-xs text-warning-ink">was {i.quantity}</span>}
        {problem && <span className="mt-0.5 block text-xs font-medium text-danger">{problem}</span>}
      </td>
      <td className="py-2 text-right tabular-nums">{amount((Number(draft?.quantity) || 0) * i.estUnitCost)}</td>
    </tr>
  );
}
