"use client";

import { useId, useState, useTransition } from "react";
import { Check, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { formatAmount } from "@/lib/money";
import { ITEM_TYPE_LABEL } from "@/lib/procurement";
import { amendNeedAndApprove } from "@/lib/requisition-actions";
import { itemChange, itemProblemText, type ItemDraftEdit as Draft } from "@/lib/purchase-file";
import type { RequisitionItem } from "@/lib/requisitions-server";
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
  const id = useId();
  const fresh = () => Object.fromEntries(items.map((i) => [i.id, { quantity: String(i.quantity), description: i.description, specs: i.specs ?? "" }])) as Record<string, Draft>;
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(fresh);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();
  const set = (itemId: string, k: keyof Draft, v: string) => setDrafts((d) => ({ ...d, [itemId]: { ...d[itemId], [k]: v } }));
  const changes = items.flatMap((i) => {
    const c = itemChange(i, drafts[i.id]);
    return c ? [c] : [];
  });
  const count = changes.reduce((n, c) => n + Object.keys(c).length - 1, 0);
  const problems = Object.fromEntries(items.map((i) => [i.id, itemProblemText(i, drafts[i.id])]));
  const anyProblem = Object.values(problems).some(Boolean);
  const before = items.reduce((n, i) => n + i.quantity * i.estUnitCost, 0);
  const after = items.reduce((n, i) => n + (Number(drafts[i.id].quantity) || 0) * i.estUnitCost, 0);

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

  const field = (has: boolean) => cn(inputClass, has && "border-warning bg-warning-tint/40");
  return (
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
            {items.map((i) => {
              const d = drafts[i.id];
              const c = itemChange(i, d);
              const problem = tried ? problems[i.id] : null;
              return (
                <tr key={i.id} className="border-t border-border align-top">
                  <td className="py-2 pr-2">
                    <input aria-label={`Item ${i.lineNo}: what is needed`} value={d.description} maxLength={300} onChange={(e) => set(i.id, "description", e.target.value)} className={field(Boolean(c?.description))} />
                    {c?.description !== undefined && <span className="mt-0.5 block text-xs text-warning-ink">was: {i.description}</span>}
                  </td>
                  <td className="py-2 pr-2">
                    <input aria-label={`Item ${i.lineNo}: specification`} value={d.specs} maxLength={1000} onChange={(e) => set(i.id, "specs", e.target.value)} className={field(c?.specs !== undefined)} />
                    {c?.specs !== undefined && <span className="mt-0.5 block text-xs text-warning-ink">was: {i.specs || "—"}</span>}
                  </td>
                  <td className="py-2 pr-2 text-text-2">{ITEM_TYPE_LABEL[i.itemType]}</td>
                  <td className="py-2 pr-2">
                    <input
                      aria-label={`Item ${i.lineNo}: quantity (${i.unit})`}
                      inputMode="decimal"
                      value={d.quantity}
                      onChange={(e) => set(i.id, "quantity", e.target.value)}
                      aria-invalid={problem ? true : undefined}
                      className={cn(field(c?.quantity !== undefined), "text-right tabular-nums")}
                    />
                    {c?.quantity !== undefined && <span className="mt-0.5 block text-right text-xs text-warning-ink">was {i.quantity}</span>}
                    {problem && <span className="mt-0.5 block text-xs font-medium text-danger">{problem}</span>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatAmount((Number(d.quantity) || 0) * i.estUnitCost)}</td>
                </tr>
              );
            })}
            <tr className="border-t border-border">
              <td colSpan={4} className="py-2 font-semibold">
                Estimate
              </td>
              <td className="py-2 text-right font-semibold tabular-nums">
                {formatAmount(after)}
                {after !== before && <span className="ml-1.5 font-normal text-text-3 line-through">{formatAmount(before)}</span>}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-[1_1_420px] flex-col gap-1.5">
          <label htmlFor={`${id}-why`} className="text-[13px] font-medium">
            Why the changes? <span className={cn("font-normal", count ? "text-warning-ink" : "text-text-3")}>{count ? `(needed: you changed ${count} thing${count === 1 ? "" : "s"})` : "(change something first)"}</span>
          </label>
          <input id={`${id}-why`} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} aria-invalid={tried && count > 0 && !reason.trim() ? true : undefined} className={inputClass} />
          {tried && count > 0 && !reason.trim() && <span className="text-xs font-medium text-danger">Say why, so {requesterName} knows.</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setDrafts(fresh());
              setReason("");
              setTried(false);
              setEditing(false);
            }}
          >
            <RotateCcw aria-hidden /> Undo my changes
          </Button>
          <Button
            loading={pending}
            disabled={pending || count === 0}
            onClick={() => {
              setTried(true);
              if (anyProblem || !reason.trim() || count === 0) return;
              start(async () => onNotice(await amendNeedAndApprove(approvalId, changes, reason)));
            }}
          >
            <Check aria-hidden /> Approve with these changes
          </Button>
        </div>
      </div>
      <p className="text-small text-text-3">It goes straight on to procurement. {requesterName} is told, and the history keeps each old and new value with your reason.</p>
    </div>
  );
}
