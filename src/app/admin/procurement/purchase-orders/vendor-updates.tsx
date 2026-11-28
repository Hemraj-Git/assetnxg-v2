"use client";

import { useState, useTransition } from "react";
import { MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { formatDate, formatTime } from "@/lib/dates";
import { addVendorUpdate } from "@/lib/po-actions";
import { VENDOR_UPDATE_LABEL, vendorUpdateKinds, type VendorUpdateKind } from "@/lib/procurement";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

const WITH_VENDOR = ["issued", "acknowledged", "part_received"];

/** What the vendor said between the PO going out and the goods (or work)
 *  arriving (owner, 28-11-2026): a timeline, and "Add an update". */
export function VendorUpdates({ po, canAct, timeZone, onNotice }: { po: PoDetail; canAct: boolean; timeZone: string; onNotice: (n: Notice) => void }) {
  const [adding, setAdding] = useState(false);
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const open = WITH_VENDOR.includes(po.status);

  return (
    <div className="flex flex-col gap-3">
      {po.expectedOn && (
        <p className="text-small text-text-2">
          Expected <span className="font-medium text-text">{formatDate(po.expectedOn)}</span>
          {po.deliverBy && po.deliverBy !== po.expectedOn ? ` (ordered for ${formatDate(po.deliverBy)})` : ""}
        </p>
      )}
      {po.vendorUpdates.length === 0 ? (
        <p className="text-small text-text-3">No updates from the vendor yet.</p>
      ) : (
        <ol className="flex flex-col gap-2 border-l border-border pl-3">
          {po.vendorUpdates.map((u) => (
            <li key={u.id} className="flex flex-col gap-0.5 text-cell">
              <span className="font-medium">
                {VENDOR_UPDATE_LABEL[u.kind as VendorUpdateKind] ?? u.kind}
                {u.newDate ? ` · expected ${formatDate(u.newDate)}` : ""}
                {u.ref ? ` · ref ${u.ref}` : ""}
              </span>
              {u.note && <span className="text-small text-text-2">{u.note}</span>}
              <span className="text-xs text-text-3">
                {when(u.at)}
                {u.byName ? ` · ${u.byName}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
      {canAct && open && (
        <Button size="sm" variant="secondary" className="w-fit" onClick={() => setAdding(true)}>
          <MessageSquarePlus aria-hidden /> Add an update
        </Button>
      )}
      {adding && (
        <AddDialog
          po={po}
          onClose={() => setAdding(false)}
          onDone={(n) => {
            setAdding(false);
            onNotice(n);
          }}
        />
      )}
    </div>
  );
}

function AddDialog({ po, onClose, onDone }: { po: PoDetail; onClose: () => void; onDone: (n: Notice) => void }) {
  const kinds = vendorUpdateKinds(po.kind);
  const [kind, setKind] = useState<VendorUpdateKind>(po.status === "issued" ? "confirmed" : kinds[1]);
  const [note, setNote] = useState("");
  const [newDate, setNewDate] = useState("");
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dated = kind === "new_date" || kind === "delayed" || kind === "dispatched" || kind === "partly_dispatched";

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Update from {po.vendorName}</DialogTitle>
          <DialogDescription>
            What the vendor said about {po.code}. {po.requesterName} is told about dispatches, delays, new dates and finished work.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <SelectField
            label="What did the vendor say?"
            name="vu-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as VendorUpdateKind)}
            options={kinds.map((k) => ({ value: k, label: VENDOR_UPDATE_LABEL[k] }))}
          />
          {kind === "confirmed" && <TextField label="Their reference" name="vu-ref" optional maxLength={120} value={ref} onChange={(e) => setRef(e.target.value)} />}
          {dated && (
            <DateField
              label={kind === "new_date" ? "New date" : "Now expected on"}
              name="vu-date"
              optional={kind !== "new_date"}
              value={newDate}
              onChange={setNewDate}
            />
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vu-note" className="text-[13px] font-medium">
              Note {kind !== "note" && <span className="text-xs font-normal text-text-3">(optional)</span>}
            </label>
            <textarea id="vu-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
          </div>
          <p className="text-xs text-text-3">Attach a courier slip or the vendor&apos;s email under Files.</p>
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
                const r = await addVendorUpdate({ poId: po.id, kind, note, newDate: dated ? newDate : "", ref: kind === "confirmed" ? ref : "" });
                if (r.error) setError(r.error);
                else onDone(r);
              })
            }
          >
            Record update
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
