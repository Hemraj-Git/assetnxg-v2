"use client";

import { useMoney } from "@/components/org-format";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-field";
import { inputClass } from "@/components/ui/field";
import { MAX_PARTS, duesFor, partAmounts, totalPercent, type PartDraft, type PaymentDue } from "@/lib/payments";
import { cn } from "cn";

/** The parts of a payment schedule: name, percent, when it is due and by how
 *  many days after. With a total, each part's amount is shown too. A plan
 *  (no total) can't name a date. */
export function PartsEditor({
  parts,
  onChange,
  service = false,
  total = null,
  currency,
}: {
  parts: PartDraft[];
  onChange: (parts: PartDraft[]) => void;
  service?: boolean;
  /** The purchase order's total, or null for a plan. */
  total?: number | null;
  currency?: string;
}) {
  const { amount, symbol } = useMoney();
  const set = (i: number, patch: Partial<PartDraft>) => onChange(parts.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const dues = duesFor(service).filter((d) => total !== null || d.value !== "on_date");
  const sum = totalPercent(parts);
  const amounts = total === null ? null : partAmounts(parts, total);
  const left = sum === null ? null : Math.round((100 - sum) * 100) / 100;
  return (
    <div className="flex flex-col gap-2">
      {parts.map((p, i) => (
        <fieldset key={i} className="grid grid-cols-[1fr_88px_36px] items-end gap-2 rounded-sm border border-border p-2.5 sm:grid-cols-[1.2fr_80px_1.6fr_110px_36px]">
          <legend className="sr-only">Part {i + 1}</legend>
          <label className="flex flex-col gap-1 text-xs text-text-2">
            Part {i + 1}
            <input className={inputClass} value={p.label} maxLength={80} placeholder="e.g. Advance" onChange={(e) => set(i, { label: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-text-2">
            Percent
            <input className={cn(inputClass, "tabular-nums")} inputMode="decimal" value={p.percent} maxLength={6} onChange={(e) => set(i, { percent: e.target.value })} />
          </label>
          <label className="col-span-2 flex flex-col gap-1 text-xs text-text-2 sm:col-span-1">
            When it is due
            <select className={cn(inputClass, "cursor-pointer pr-8")} value={p.due} onChange={(e) => set(i, { due: e.target.value as PaymentDue })}>
              {dues.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {p.due === "on_date" ? (
            <div className="flex flex-col gap-1 text-xs text-text-2 max-sm:col-span-2">
              <span>Date</span>
              <DateInput label={`Part ${i + 1}: date`} value={p.date} onChange={(date) => set(i, { date })} />
            </div>
          ) : (
            <label className="flex flex-col gap-1 text-xs text-text-2 max-sm:col-span-2">
              Within (days)
              <input className={cn(inputClass, "tabular-nums")} inputMode="numeric" value={p.days} maxLength={3} placeholder="0" onChange={(e) => set(i, { days: e.target.value })} />
            </label>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove part ${i + 1}`}
            disabled={parts.length === 1}
            className="max-sm:col-start-3 max-sm:row-start-1"
            onClick={() => onChange(parts.filter((_, j) => j !== i))}
          >
            <Trash2 aria-hidden />
          </Button>
          {amounts && (
            <p className="col-span-full text-xs text-text-3 tabular-nums">
              {currency ?? symbol} {amount(amounts[i])}
            </p>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={parts.length >= MAX_PARTS}
          onClick={() => onChange([...parts, { label: "", percent: left !== null && left > 0 ? String(left) : "", due: "after_receipt", days: "0", date: "" }])}
        >
          <Plus aria-hidden /> Add a part
        </Button>
        <p role="status" className={cn("text-small tabular-nums", sum === 100 ? "text-success-ink" : "font-medium text-danger-ink")}>
          {sum === 100 ? "Adds up to 100%" : `Adds up to ${sum ?? "?"}%. It must be 100%.`}
        </p>
      </div>
    </div>
  );
}
