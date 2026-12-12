"use client";

import { useState, useTransition } from "react";
import { MessageSquarePlus } from "lucide-react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatTime } from "@/lib/dates";
import { addVendorUpdate } from "@/lib/po-actions";
import { VENDOR_UPDATE_LABEL, vendorUpdateKinds, type VendorUpdateKind } from "@/lib/procurement";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { vendorUpdateSchema, type VendorUpdateValues } from "@/lib/schemas/procurement-forms";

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
  const form = useZodForm<VendorUpdateValues>(vendorUpdateSchema, { kind: po.status === "issued" ? "confirmed" : kinds[1], note: "", newDate: "", ref: "" });
  const [pending, start] = useTransition();
  const kind = useWatch({ control: form.control, name: "kind" }) as VendorUpdateKind;
  const dated = kind === "new_date" || kind === "delayed" || kind === "dispatched" || kind === "partly_dispatched";
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await addVendorUpdate({ poId: po.id, kind: v.kind as VendorUpdateKind, note: v.note, newDate: dated ? v.newDate : "", ref: v.kind === "confirmed" ? v.ref : "" });
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">Update from {po.vendorName}</DialogTitle>
            <DialogDescription>
              What the vendor said about {po.code}. {po.requesterName} is told about dispatches, delays, new dates and finished work.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <FormSelect label="What did the vendor say?" name="kind" options={kinds.map((k) => ({ value: k, label: VENDOR_UPDATE_LABEL[k] }))} />
            {kind === "confirmed" && <FormText label="Their reference" name="ref" optional maxLength={120} />}
            {dated && <FormDate label={kind === "new_date" ? "New date" : "Now expected on"} name="newDate" optional={kind !== "new_date"} />}
            <FormTextarea label="Note" name="note" optional={kind !== "note"} rows={3} maxLength={1000} />
            <p className="text-xs text-text-3">Attach a courier slip or the vendor&apos;s email under Files.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Record update
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
