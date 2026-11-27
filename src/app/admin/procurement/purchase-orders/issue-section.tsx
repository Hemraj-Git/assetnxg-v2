"use client";

import { useState, useTransition } from "react";
import { HandHelping } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { issueToRequester } from "@/lib/receipt-actions";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

/** Issue goods to the requester (owner's workflow, 24-11 and 27-11-2026):
 *  out of the inventory, recorded against the requisition. Up to what has
 *  been added to the inventory and not yet issued, per line. */
export function IssueSection({ po, canIssue, timeZone, onNotice }: { po: PoDetail; canIssue: boolean; timeZone: string; onNotice: (n: Notice) => void }) {
  const left = (l: PoDetail["issueLines"][number]) => Math.max(0, l.stocked - l.issued);
  const awaiting = po.issueLines.reduce((n, l) => n + l.awaitingInventory, 0);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(po.issueLines.map((l) => [l.requisitionItemId, String(left(l) || "")])));
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const anyLeft = po.issueLines.some((l) => left(l) > 0);
  const open = canIssue && po.requisitionStatus === "ordered" && anyLeft;

  return (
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
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {l.stocked}
                {l.awaitingInventory > 0 && <span className="block text-xs text-warning-ink">+{l.awaitingInventory} to add</span>}
              </td>
              <td className="py-1.5 text-right tabular-nums">{l.issued}</td>
              {open && (
                <td className="py-1.5 pl-2 text-right">
                  {left(l) > 0 ? (
                    <input
                      aria-label={`${l.description}: how many to give now`}
                      inputMode="numeric"
                      value={qty[l.requisitionItemId] ?? ""}
                      onChange={(e) => setQty((q) => ({ ...q, [l.requisitionItemId]: e.target.value }))}
                      className={cn(inputClass, "ml-auto w-20 text-right tabular-nums")}
                    />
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
              {i.issuedByName ? ` · ${i.issuedByName}` : ""}: {i.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}`).join(", ")}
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
          <input aria-label="Note (optional)" placeholder="Note (optional), e.g. who collected it" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          <Button
            className="w-fit"
            disabled={busy}
            onClick={() =>
              start(async () => {
                const r = await issueToRequester(
                  po.requisitionId,
                  po.issueLines.filter((l) => left(l) > 0).map((l) => ({ requisitionItemId: l.requisitionItemId, quantity: qty[l.requisitionItemId] ?? "" })),
                  note,
                );
                onNotice(r);
                if (!r.error) setNote("");
              })
            }
          >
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
    </div>
  );
}
