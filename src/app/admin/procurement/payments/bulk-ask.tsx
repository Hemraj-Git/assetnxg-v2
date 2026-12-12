"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { FormProvider, useFormContext } from "react-hook-form";
import { Send, Wallet } from "lucide-react";
import { FormDate, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { requestPayment } from "@/lib/payment-actions";
import { dueText, partState } from "@/lib/payments";
import type { PartToRequest } from "@/lib/payments-server";
import { bulkAskSchema, type BulkAskValues } from "@/lib/schemas/payment";
import { cn } from "cn";
import { StateChip } from "../payment-parts";

type Notice = { error: string | null; success: string | null };

/** Payments due and not asked for (owner, 10-12-2026): the Manager ticks
 *  several and asks for their approval together. Each is the full part and
 *  becomes its own payment request (Dean, then Director, then Accounts). To
 *  ask for less, or attach a file, ask for one on its own. */
export function BulkAsk({
  due,
  isPm,
  currency,
  today,
  onAskOne,
  onNotice,
}: {
  due: PartToRequest[];
  isPm: boolean;
  currency: string;
  /** Today, ISO. */
  today: string;
  /** Ask for one part (any amount), in the usual dialog. */
  onAskOne: (d: PartToRequest) => void;
  onNotice: (n: Notice) => void;
}) {
  const { amount } = useMoney();
  const id = useId();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  // The invoice details and remarks; a part unticked (or Cancel) drops its details.
  const form = useZodForm<BulkAskValues>(bulkAskSchema, { rows: {}, remarks: "" }, { shouldUnregister: true });
  const [pending, start] = useTransition();
  const money = (n: number) => `${currency} ${amount(n)}`;
  const chosen = due.filter((d) => picked.has(d.part.id));
  const sum = chosen.reduce((n, d) => n + d.left, 0);
  const toggle = (partId: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(partId)) n.delete(partId);
      else n.add(partId);
      return n;
    });
  const all = due.length > 0 && chosen.length === due.length;
  const fileHref = (d: PartToRequest) => `/admin/procurement/${encodeURIComponent(d.poCode)}`;

  const send = form.handleSubmit((v) =>
    start(async () => {
      const ok: string[] = [];
      const failed: string[] = [];
      for (const d of chosen) {
        const e = v.rows[d.part.id] ?? { invoiceNo: "", invoiceDate: "" };
        const r = await requestPayment(d.poId, d.part.id, { amount: String(d.left), remarks: v.remarks, invoiceNo: e.invoiceNo, invoiceDate: e.invoiceDate });
        if (r.error) failed.push(`${d.poCode} (${d.part.label}): ${r.error}`);
        else ok.push(d.part.id);
      }
      setPicked(new Set(failed.length ? chosen.filter((d) => !ok.includes(d.part.id)).map((d) => d.part.id) : []));
      if (!failed.length) setOpen(false);
      onNotice(
        failed.length
          ? { error: `${ok.length ? `${ok.length} sent for approval. ` : ""}${failed.length} couldn't be: ${failed.join("; ")}`, success: null }
          : { error: null, success: `${ok.length} sent for approval. Each goes to the Dean, then the Director.` },
      );
      if (!failed.length) form.reset({ rows: {}, remarks: "" });
    }),
  );

  return (
    <section aria-label="Parts due" className="flex flex-col gap-2">
      <h2 className="text-card-title">Due, not asked for ({due.length})</h2>
      {isPm && chosen.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary/30 bg-primary-weak px-3.5 py-2.5">
          <span className="font-semibold text-primary-ink tabular-nums">
            {chosen.length} selected · {money(sum)}
          </span>
          <button type="button" className="text-small text-primary-ink underline-offset-2 hover:underline" onClick={() => setPicked(new Set())}>
            Clear
          </button>
          {!open && (
            <Button className="ml-auto" onClick={() => setOpen(true)}>
              <Send aria-hidden /> Ask for approval of {chosen.length}…
            </Button>
          )}
        </div>
      )}
      <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
        {isPm && due.length > 1 && (
          <li className="flex items-center gap-3 px-3 py-2 text-small text-text-2">
            <input
              id={`${id}-all`}
              type="checkbox"
              checked={all}
              onChange={() => setPicked(all ? new Set() : new Set(due.map((d) => d.part.id)))}
              className="size-4 accent-[var(--color-primary)]"
            />
            <label htmlFor={`${id}-all`}>Select all</label>
          </li>
        )}
        {due.map((d) => (
          <li key={d.part.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 p-3", picked.has(d.part.id) && "bg-primary-weak/40")}>
            {isPm && (
              <input
                type="checkbox"
                aria-label={`Select ${d.poCode}, ${d.part.label}`}
                checked={picked.has(d.part.id)}
                onChange={() => toggle(d.part.id)}
                className="size-4 accent-[var(--color-primary)]"
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{d.vendorName}</span>
              <span className="block text-small text-text-2">
                <Link href={fileHref(d)} className="id">
                  {d.poCode}
                </Link>{" "}
                · {d.part.label} · {dueText(d.part, d.service)}
              </span>
            </span>
            <StateChip state={partState(d.part, today)} />
            <span className="font-medium tabular-nums">{money(d.left)}</span>
            {isPm && (
              <Button size="sm" variant="secondary" onClick={() => onAskOne(d)}>
                <Wallet aria-hidden /> Ask for payment
              </Button>
            )}
          </li>
        ))}
      </ul>

      {isPm && open && chosen.length > 0 && (
        <FormProvider {...form}>
        <section aria-label="Ask for approval" className="overflow-hidden rounded-md border-[1.5px] border-primary bg-surface">
          <h3 className="bg-primary-weak px-4 py-2.5 font-semibold text-primary-ink">Ask for approval of {chosen.length} payment{chosen.length === 1 ? "" : "s"}</h3>
          <div className="flex flex-col gap-3 px-4 py-3.5">
            <div className="hidden grid-cols-[minmax(0,2fr)_140px_180px_170px] items-end gap-3 text-xs text-text-3 md:grid">
              <span>Payment</span>
              <span className="text-right">Amount (full part)</span>
              <span>Invoice or proforma no. (optional)</span>
              <span />
            </div>
            {chosen.map((d) => (
              <div key={d.part.id} className="grid items-end gap-3 border-t border-border pt-3 md:grid-cols-[minmax(0,2fr)_140px_180px_170px]">
                <span className="text-cell">
                  <span className="font-medium">{d.vendorName}</span> <span className="id text-text-3">{d.poCode}</span>
                  <span className="block text-small text-text-2">{d.part.label}</span>
                </span>
                <span className="text-right tabular-nums">{money(d.left)}</span>
                <InvoiceNo partId={d.part.id} label={`${d.poCode}: invoice or proforma number`} />
                <FormDate label="Invoice date" name={`rows.${d.part.id}.invoiceDate`} optional />
              </div>
            ))}
            <FormTextarea label="Remarks for all" name="remarks" optional rows={2} maxLength={1000} className="mt-1" />
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
              <p className="flex-[1_1_380px] text-small text-text-2">
                Each becomes its own payment request, approved by the Dean, then the Director, and paid by Accounts. To ask for less than a full part, or attach a file, ask for it on its own.
              </p>
              <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button loading={pending} onClick={() => void send()}>
                <Send aria-hidden /> Ask for approval of {chosen.length}
              </Button>
            </div>
          </div>
        </section>
        </FormProvider>
      )}
    </section>
  );
}

function InvoiceNo({ partId, label }: { partId: string; label: string }) {
  const name = `rows.${partId}.invoiceNo`;
  const error = useFieldError(name);
  const { register } = useFormContext();
  return (
    <span className="flex flex-col gap-1">
      <input aria-label={label} maxLength={80} aria-invalid={error ? true : undefined} className={inputClass} {...register(name, { value: "" })} />
      {error && <span className="text-xs font-medium text-danger">{error}</span>}
    </span>
  );
}
