"use client";

import { useState, useTransition } from "react";
import { FormProvider, useFormContext, useWatch } from "react-hook-form";
import { HandHelping } from "lucide-react";
import { FormText, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { inputClass } from "@/components/ui/field";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { issueToRequester } from "@/lib/receipt-actions";
import { issueSchema, type IssueValues } from "@/lib/schemas/receipt";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

/** Issue goods to the requester (owner's workflow, 24-11 and 27-11-2026):
 *  out of the inventory, recorded against the requisition, up to what has
 *  been added to the inventory and not yet issued. Assets: the requester
 *  then registers each one (where it is, serial number), owner 28-11-2026. */
export function IssueSection({ po, canIssue, timeZone, onNotice }: { po: PoDetail; canIssue: boolean; timeZone: string; onNotice: (n: Notice) => void }) {
  const left = (l: PoDetail["issueLines"][number]) => Math.max(0, l.stocked - l.issued);
  const awaiting = po.issueLines.reduce((n, l) => n + l.awaitingInventory, 0);
  // Only the lines with something left to give.
  const givable = po.issueLines.filter((l) => left(l) > 0);
  const form = useZodForm<IssueValues>(issueSchema(givable.map(left)), {
    lines: givable.map((l) => ({ requisitionItemId: l.requisitionItemId, quantity: String(left(l)) })),
    note: "",
  });
  const values = (useWatch({ control: form.control, name: "lines" }) ?? []) as IssueValues["lines"];
  const qty = Object.fromEntries(values.map((v) => [v.requisitionItemId, v.quantity]));
  const linesError = useFieldError("lines", form.control);
  const [confirming, setConfirming] = useState(false);
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const anyLeft = po.issueLines.some((l) => left(l) > 0);
  const open = canIssue && po.requisitionStatus === "ordered" && anyLeft;
  const giving = po.issueLines.filter((l) => left(l) > 0 && Number(qty[l.requisitionItemId] || 0) > 0);

  const ask = form.handleSubmit(() => setConfirming(true));
  const issue = () =>
    start(async () => {
      const v = form.getValues();
      const r = await issueToRequester(po.requisitionId, v.lines, v.note);
      onNotice(r);
      setConfirming(false);
      if (!r.error) form.setValue("note", "");
    });

  return (
    <FormProvider {...form}>
    <div className="flex flex-col gap-3">
      <table className="w-full text-cell">
        <thead className="text-left text-xs text-text-3">
          <tr>
            <th className="pb-1 font-normal">Item</th>
            <th className="pb-1 text-right font-normal">In inventory</th>
            <th className="pb-1 text-right font-normal">Issued</th>
            {open && <th className="pb-1 text-right font-normal">Give now</th>}
          </tr>
        </thead>
        <tbody>
          {po.issueLines.map((l) => (
            <tr key={l.requisitionItemId} className="border-t border-border align-middle">
              <td className="py-1.5 pr-2">
                {l.description} <span className="text-text-3">{l.unit}</span>
                {l.isEquipment && <span className="block text-xs text-text-3">Asset: {po.requesterName} registers each one (where it is, serial number)</span>}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {l.stocked}
                {l.awaitingInventory > 0 && <span className="block text-xs text-warning-ink">+{l.awaitingInventory} to add</span>}
              </td>
              <td className="py-1.5 text-right tabular-nums">{l.issued}</td>
              {open && (
                <td className="py-1.5 pl-2 text-right">
                  {left(l) > 0 ? (
                    <GiveNow index={givable.indexOf(l)} label={`${l.description}: how many to give now`} />
                  ) : (
                    <span className="text-text-3">—</span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {po.issues.length > 0 && (
        <ul className="flex flex-col gap-1 text-small text-text-2">
          {po.issues.map((i) => (
            <li key={i.id}>
              <span className="id">{i.code}</span> · {when(i.issuedAt)}
              {i.issuedByName ? ` · ${i.issuedByName}` : ""}:{" "}
              {i.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}${l.assetCodes.length ? ` (as ${l.assetCodes.join(", ")})` : ""}`).join(", ")}
            </li>
          ))}
        </ul>
      )}

      {awaiting > 0 && (
        <p className="text-small text-warning-ink">
          {awaiting} received {awaiting === 1 ? "item isn't" : "items aren't"} in the inventory yet. Add {awaiting === 1 ? "it" : "them"} from the delivery above, then issue.
        </p>
      )}

      {open ? (
        <div className="flex flex-col gap-2">
          {linesError && <p className="text-xs font-medium text-danger">{linesError}</p>}
          <FormText name="note" label="Note" optional placeholder="e.g. who collected it" maxLength={500} />
          <Button className="w-fit" disabled={busy || giving.length === 0} onClick={() => void ask()}>
            <HandHelping aria-hidden /> Issue to {po.requesterName}
          </Button>
        </div>
      ) : (
        <p className="text-small text-text-3">
          {po.requisitionStatus === "completed"
            ? "Everything received has been issued. The request is completed."
            : anyLeft
              ? "The Procurement Executive issues these to the requester."
              : "Nothing in the inventory is waiting to be issued."}
        </p>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={(o) => !o && !busy && setConfirming(false)}
        title={`Issue to ${po.requesterName}?`}
        description={`${giving.map((l) => `${qty[l.requisitionItemId]} ${l.unit} ${l.description}`).join(", ")}. It leaves the inventory and can't be undone; ${po.requesterName} is told it is ready to collect.`}
        confirmLabel="Issue"
        tone="primary"
        pending={busy}
        onConfirm={issue}
      />
    </div>
    </FormProvider>
  );
}

function GiveNow({ index, label }: { index: number; label: string }) {
  const error = useFieldError(`lines.${index}.quantity`);
  return (
    <span className="flex flex-col items-end gap-0.5">
      <FormQty name={`lines.${index}.quantity`} label={label} invalid={Boolean(error)} />
      {error && <span className="text-xs font-medium text-danger">{error}</span>}
    </span>
  );
}

function FormQty({ name, label, invalid }: { name: `lines.${number}.quantity`; label: string; invalid: boolean }) {
  const { register } = useFormContext<IssueValues>();
  return <input aria-label={label} inputMode="numeric" aria-invalid={invalid ? true : undefined} className={cn(inputClass, "ml-auto w-20 text-right tabular-nums")} {...register(name)} />;
}
