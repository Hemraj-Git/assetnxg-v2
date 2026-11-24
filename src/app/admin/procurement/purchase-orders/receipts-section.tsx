"use client";

import { useState, useTransition } from "react";
import { Clock, PackagePlus, Pencil, Stamp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail, Receipt } from "@/lib/purchase-orders-server";
import { cancelReceipt, saveReceipt, signOffReceipt, type ReceiptLineInput } from "@/lib/receipt-actions";
import { cn } from "cn";
import { ProcurementFilesPanel } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };
/** The Procurement Executive (or Manager) receives, checks and signs off. */
export type ReceiptAccess = { canRecord: boolean };
/** The store's list (spares), for where each line goes. */
export type StoreChoices = { items: { id: string; label: string }[]; subCategories: { id: string; label: string }[] };

const RECEIVABLE = ["issued", "acknowledged", "part_received"];
const NEW_ITEM = "__new";

/** Goods received against one purchase order (owner's workflow, 24-11-2026):
 *  the Executive checks quantities against the PO, records shortages and
 *  rejections with a reason, and signs it off. Accepted items go into the
 *  store's stock (an existing store item, or a new one). */
export function ReceiptsSection({
  po,
  access,
  store,
  today,
  timeZone,
  onNotice,
}: {
  po: PoDetail;
  access: ReceiptAccess;
  store: StoreChoices;
  today: string;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState<{ receipt: Receipt | null } | null>(null);
  const [cancelling, setCancelling] = useState<Receipt | null>(null);
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const line = (id: string) => po.lines.find((l) => l.id === id);
  const itemName = (id: string | null) => (id ? (store.items.find((s) => s.id === id)?.label ?? "a store item") : null);
  const drafts = po.receipts.filter((r) => r.status === "draft");
  const canReceive = access.canRecord && RECEIVABLE.includes(po.status) && drafts.length === 0;

  return (
    <div className="flex flex-col gap-3">
      {po.receipts.length === 0 && <p className="text-small text-text-3">Nothing received yet.</p>}
      {po.receipts.map((g) => (
        <div key={g.id} className={cn("flex flex-col gap-2 rounded-sm border border-border p-3", g.status === "cancelled" && "opacity-60")}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="id">{g.code}</span>
            <StatusChip tone={g.status === "signed" ? "success" : g.status === "draft" ? "info" : "neutral"} icon={g.status === "signed" ? Stamp : g.status === "draft" ? Clock : X}>
              {g.status === "signed" ? "Signed off" : g.status === "draft" ? "Not signed off yet" : "Cancelled"}
            </StatusChip>
            <span className="text-small text-text-2">
              Arrived {formatDate(g.receivedOn)}
              {g.deliveryNoteNo ? ` · delivery note ${g.deliveryNoteNo}` : ""}
            </span>
          </div>
          <table className="w-full text-cell">
            <thead className="text-left text-xs text-text-3">
              <tr>
                <th className="pb-1 font-normal">Item</th>
                <th className="pb-1 text-right font-normal">Received</th>
                <th className="pb-1 text-right font-normal">Accepted</th>
                <th className="pb-1 text-right font-normal">Rejected</th>
              </tr>
            </thead>
            <tbody>
              {g.lines
                .filter((l) => l.received > 0)
                .map((l) => {
                  const into = itemName(l.spareId ?? line(l.poItemId)?.spareId ?? null) ?? (l.newItem ? `new store item "${l.newItem.name}"` : null);
                  return (
                    <tr key={l.poItemId} className="border-t border-border align-top">
                      <td className="py-1 pr-2">
                        {line(l.poItemId)?.description ?? "—"}
                        {l.condition && <span className="block text-small text-text-3">{l.condition}</span>}
                        {l.accepted > 0 && (
                          <span className="block text-xs text-text-3">
                            {g.status === "signed" ? "Into stock" : "Goes into stock"}: {into ?? <span className="font-medium text-warning-ink">store item not chosen yet</span>}
                          </span>
                        )}
                        {l.isEquipment && (
                          <span className="block text-xs text-text-3">
                            Equipment · {l.assetCount} of {l.accepted} registered as assets
                            {l.warrantyUntil ? ` · warranty until ${formatDate(l.warrantyUntil)}` : ""}
                          </span>
                        )}
                      </td>
                      <td className="py-1 text-right tabular-nums">{l.received}</td>
                      <td className="py-1 text-right tabular-nums">{l.accepted}</td>
                      <td className={cn("py-1 text-right tabular-nums", l.rejected > 0 && "font-medium text-danger-ink")}>{l.rejected}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          {g.notes && <p className="text-small text-text-2">{g.notes}</p>}
          {g.signedOff && (
            <p className="text-small text-text-2">
              Signed off by {g.signedOff.by ?? "—"}, {when(g.signedOff.at)}
            </p>
          )}
          {g.cancelledReason && <p className="text-small text-text-2">Cancelled: {g.cancelledReason}</p>}
          {g.status !== "cancelled" && (
            <ProcurementFilesPanel
              table="goods_receipts"
              recordId={g.id}
              files={g.files}
              kinds={["delivery_note", "invoice", "manual", "warranty", "other"]}
              canAdd={access.canRecord}
            />
          )}
          {g.status === "draft" && access.canRecord && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => start(async () => onNotice(await signOffReceipt(g.id)))}>
                <Stamp aria-hidden /> Sign off and add to stock
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setEditing({ receipt: g })}>
                <Pencil aria-hidden /> Change
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCancelling(g)}>
                <X aria-hidden /> Cancel
              </Button>
            </div>
          )}
        </div>
      ))}

      {canReceive && (
        <Button variant="secondary" className="w-fit" onClick={() => setEditing({ receipt: null })}>
          <PackagePlus aria-hidden /> Record goods received
        </Button>
      )}
      {access.canRecord && drafts.length > 0 && RECEIVABLE.includes(po.status) && (
        <p className="text-xs text-text-3">Sign off or cancel the receipt above before recording another.</p>
      )}

      {editing && (
        <ReceiptDialog
          key={editing.receipt?.id ?? "new"}
          po={po}
          receipt={editing.receipt}
          store={store}
          today={today}
          onClose={() => setEditing(null)}
          onDone={(n) => {
            setEditing(null);
            onNotice(n);
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          code={cancelling.code}
          pending={busy}
          onClose={() => setCancelling(null)}
          onConfirm={(reason) =>
            start(async () => {
              const r = await cancelReceipt(cancelling.id, reason);
              onNotice(r);
              if (!r.error) setCancelling(null);
            })
          }
        />
      )}
    </div>
  );
}

function ReceiptDialog({
  po,
  receipt,
  store,
  today,
  onClose,
  onDone,
}: {
  po: PoDetail;
  receipt: Receipt | null;
  store: StoreChoices;
  today: string;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const [receivedOn, setReceivedOn] = useState(receipt ? formatDate(receipt.receivedOn) : today);
  const [dc, setDc] = useState(receipt?.deliveryNoteNo ?? "");
  const [notes, setNotes] = useState(receipt?.notes ?? "");
  const [lines, setLines] = useState<ReceiptLineInput[]>(
    po.lines.map((l) => {
      const g = receipt?.lines.find((x) => x.poItemId === l.id);
      return {
        poItemId: l.id,
        received: g ? String(g.received) : "",
        accepted: g ? String(g.accepted) : "",
        rejected: g ? String(g.rejected) : "",
        condition: g?.condition ?? "",
        isEquipment: g?.isEquipment ?? false,
        warrantyUntil: g?.warrantyUntil ? formatDate(g.warrantyUntil) : "",
        spareId: g?.spareId ?? null,
        newItem: g?.newItem ?? null,
      };
    }),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<ReceiptLineInput>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">{receipt ? `Change ${receipt.code}` : `Goods received against ${po.code}`}</DialogTitle>
          <DialogDescription>
            Check what arrived against the purchase order and the delivery note. Record any shortage or rejection with the reason. Only accepted items go into stock, when you sign it off.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Arrived on" name="grn-on" placeholder="DD-MM-YYYY" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
            <TextField label="Delivery note (challan) no." name="grn-dc" maxLength={80} value={dc} onChange={(e) => setDc(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            {po.lines.map((l, i) => {
              // A draft counts only once it is signed off.
              const due = l.quantity - l.receivedQuantity;
              const v = lines[i];
              const fixed = l.spareId ? (store.items.find((s) => s.id === l.spareId)?.label ?? "its store item") : null;
              const pick = v.newItem ? NEW_ITEM : (v.spareId ?? "");
              return (
                <fieldset key={l.id} className="flex flex-col gap-2 rounded-sm border border-border p-2.5">
                  <legend className="px-1 text-[13px] font-medium">
                    {l.lineNo}. {l.description}{" "}
                    <span className="font-normal text-text-3">
                      · {due} {l.unit} still due of {l.quantity}
                    </span>
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    <Qty label="Received" value={v.received} onChange={(x) => set(i, { received: x, accepted: x && !v.rejected ? x : v.accepted })} />
                    <Qty label="Accepted" value={v.accepted} onChange={(x) => set(i, { accepted: x })} />
                    <Qty label="Rejected" value={v.rejected} onChange={(x) => set(i, { rejected: x })} />
                  </div>
                  <input
                    aria-label={`${l.description}: condition or reason`}
                    placeholder={Number(v.rejected) > 0 ? "Why were some rejected? (needed)" : "Condition or shortage (optional)"}
                    maxLength={500}
                    value={v.condition}
                    onChange={(e) => set(i, { condition: e.target.value })}
                    aria-invalid={Number(v.rejected) > 0 && !v.condition.trim() ? true : undefined}
                    className={inputClass}
                  />
                  {fixed ? (
                    <p className="text-xs text-text-3">Goes into stock as {fixed}.</p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-xs text-text-3">
                        Goes into the store as
                        <select
                          value={pick}
                          onChange={(e) =>
                            set(
                              i,
                              e.target.value === NEW_ITEM
                                ? { spareId: null, newItem: { name: l.description.slice(0, 120), subCategoryId: store.subCategories[0]?.id ?? "" } }
                                : { spareId: e.target.value || null, newItem: null },
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Choose the store item</option>
                          <option value={NEW_ITEM}>+ Add it as a new store item</option>
                          {store.items.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {v.newItem && (
                        <>
                          <label className="flex flex-col gap-1 text-xs text-text-3">
                            Name in the store
                            <input
                              maxLength={120}
                              value={v.newItem.name}
                              onChange={(e) => set(i, { newItem: { ...v.newItem!, name: e.target.value } })}
                              className={inputClass}
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-xs text-text-3 sm:col-span-2">
                            Sub-category
                            <select
                              value={v.newItem.subCategoryId}
                              onChange={(e) => set(i, { newItem: { ...v.newItem!, subCategoryId: e.target.value } })}
                              className={inputClass}
                            >
                              {store.subCategories.length === 0 && <option value="">Add a sub-category on the Categories page first</option>}
                              {store.subCategories.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={v.isEquipment} onChange={(e) => set(i, { isEquipment: e.target.checked })} className="accent-(--color-primary)" />
                      Equipment: also register as an asset
                    </label>
                    {v.isEquipment && (
                      <input aria-label={`${l.description}: warranty until`} placeholder="Warranty until DD-MM-YYYY" value={v.warrantyUntil} onChange={(e) => set(i, { warrantyUntil: e.target.value })} className={cn(inputClass, "w-56")} />
                    )}
                  </div>
                </fieldset>
              );
            })}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="grn-notes" className="text-[13px] font-medium">
              Notes <span className="text-xs font-normal text-text-3">(optional)</span>
            </label>
            <textarea id="grn-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
          </div>
          <p className="text-xs text-text-3">Attach the delivery note, manual and warranty card once it is recorded.</p>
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
                const r = await saveReceipt({ id: receipt?.id ?? null, poId: po.id, receivedOn, deliveryNoteNo: dc, notes, lines });
                if (r.error) setError(r.error);
                else onDone(r);
              })
            }
          >
            {receipt ? "Save receipt" : "Record receipt"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Qty({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-text-3">
      {label}
      <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" className={cn(inputClass, "tabular-nums")} />
    </label>
  );
}

function CancelDialog({ code, pending, onClose, onConfirm }: { code: string; pending: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Cancel {code}?</DialogTitle>
          <DialogDescription>Nothing is added to the order or the stock. Record it again if needed.</DialogDescription>
        </DialogHeader>
        <textarea aria-label="Why?" rows={3} maxLength={300} value={reason} placeholder="Why?" onChange={(e) => setReason(e.target.value)} className={cn(inputClass, "h-auto min-h-20 py-2")} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button type="button" variant="destructive" loading={pending} disabled={!reason.trim()} onClick={() => onConfirm(reason)}>
            Cancel the receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
