"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, Clock, PackagePlus, Pencil, ShieldCheck, Stamp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail, Receipt, ReceiptCheck } from "@/lib/purchase-orders-server";
import { cancelReceipt, checkReceipt, saveReceipt, signOffReceipt, type ReceiptLineInput } from "@/lib/receipt-actions";
import { cn } from "cn";
import { ProcurementFilesPanel } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };
export type ReceiptAccess = { canRecord: boolean; canSignOff: boolean; isSecurity: boolean };

const RECEIVABLE = ["issued", "acknowledged", "part_received"];

/** Goods received against one purchase order (FL6): each receipt, its
 *  checks and sign-off, its files; recording a new one. */
export function ReceiptsSection({
  po,
  access,
  today,
  timeZone,
  onNotice,
}: {
  po: PoDetail;
  access: ReceiptAccess;
  today: string;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState<{ receipt: Receipt | null } | null>(null);
  const [checking, setChecking] = useState<Receipt | null>(null);
  const [cancelling, setCancelling] = useState<Receipt | null>(null);
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const line = (id: string) => po.lines.find((l) => l.id === id);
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
              {g.status === "signed" ? "Signed off" : g.status === "draft" ? "Being checked" : "Cancelled"}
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
                .map((l) => (
                  <tr key={l.poItemId} className="border-t border-border align-top">
                    <td className="py-1 pr-2">
                      {line(l.poItemId)?.description ?? "—"}
                      {l.condition && <span className="block text-small text-text-3">{l.condition}</span>}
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
                ))}
            </tbody>
          </table>
          {g.notes && <p className="text-small text-text-2">{g.notes}</p>}
          <CheckLine label="Requester" check={g.requesterCheck} when={when} />
          <CheckLine label="Building Security Supervisor" check={g.securityCheck} when={when} />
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
              canAdd={access.canRecord || access.canSignOff || access.isSecurity}
            />
          )}
          {g.status === "draft" && (
            <div className="flex flex-wrap gap-2">
              {access.canSignOff && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => start(async () => onNotice(await signOffReceipt(g.id)))}
                >
                  <Stamp aria-hidden /> Sign off
                </Button>
              )}
              {access.isSecurity && (
                <Button size="sm" variant="secondary" onClick={() => setChecking(g)}>
                  <ShieldCheck aria-hidden /> Security check
                </Button>
              )}
              {access.canRecord && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setEditing({ receipt: g })}>
                    <Pencil aria-hidden /> Change
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setCancelling(g)}>
                    <X aria-hidden /> Cancel
                  </Button>
                </>
              )}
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
        <p className="text-xs text-text-3">Finish or cancel the receipt being checked before recording another.</p>
      )}

      {editing && (
        <ReceiptDialog
          key={editing.receipt?.id ?? "new"}
          po={po}
          receipt={editing.receipt}
          today={today}
          onClose={() => setEditing(null)}
          onDone={(n) => {
            setEditing(null);
            onNotice(n);
          }}
        />
      )}
      {checking && (
        <CheckDialog
          title={`Security check · ${checking.code}`}
          pending={busy}
          onClose={() => setChecking(null)}
          onConfirm={(ok, remarks) =>
            start(async () => {
              const r = await checkReceipt(checking.id, "security", ok, remarks);
              onNotice(r);
              if (!r.error) setChecking(null);
            })
          }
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

function CheckLine({ label, check, when }: { label: string; check: ReceiptCheck | null; when: (ts: string) => string }) {
  if (!check) {
    return (
      <p className="flex items-center gap-1.5 text-small text-text-3">
        <Clock aria-hidden className="size-3.5" /> {label}: not checked yet
      </p>
    );
  }
  return (
    <p className={cn("flex items-start gap-1.5 text-small", check.ok ? "text-text-2" : "font-medium text-warning-ink")}>
      {check.ok ? <CircleCheck aria-hidden className="mt-0.5 size-3.5 text-success" /> : <CircleAlert aria-hidden className="mt-0.5 size-3.5" />}
      <span>
        {label}: {check.ok ? "all as ordered" : "a problem"} ({check.by ?? "—"}, {when(check.at)})
        {check.remarks ? ` · “${check.remarks}”` : ""}
      </span>
    </p>
  );
}

function ReceiptDialog({
  po,
  receipt,
  today,
  onClose,
  onDone,
}: {
  po: PoDetail;
  receipt: Receipt | null;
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
            What arrived, checked against the purchase order and the delivery note. The requester and the Building Security Supervisor check it, then the Executive signs it off.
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
                  <input aria-label={`${l.description}: condition`} placeholder="Condition, damage, what was rejected and why (optional)" maxLength={500} value={v.condition} onChange={(e) => set(i, { condition: e.target.value })} className={inputClass} />
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={v.isEquipment} onChange={(e) => set(i, { isEquipment: e.target.checked })} className="accent-(--color-primary)" />
                      Equipment: register as an asset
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
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" className={cn(inputClass, "tabular-nums")} />
    </label>
  );
}

function CheckDialog({ title, pending, onClose, onConfirm }: { title: string; pending: boolean; onClose: () => void; onConfirm: (ok: boolean, remarks: string) => void }) {
  const [ok, setOk] = useState(true);
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">{title}</DialogTitle>
          <DialogDescription>Checked against the purchase order and the delivery note.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="radio" checked={ok} onChange={() => setOk(true)} className="accent-(--color-primary)" /> All as ordered
          </label>
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="radio" checked={!ok} onChange={() => setOk(false)} className="accent-(--color-primary)" /> There is a problem
          </label>
          <textarea
            aria-label="Remarks"
            rows={3}
            maxLength={1000}
            value={remarks}
            placeholder={ok ? "Remarks (optional)" : "What is wrong?"}
            onChange={(e) => setRemarks(e.target.value)}
            aria-invalid={tried && !ok && !remarks.trim() ? true : undefined}
            className={cn(inputClass, "h-auto min-h-20 py-2")}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button
            type="button"
            loading={pending}
            onClick={() => {
              setTried(true);
              if (ok || remarks.trim()) onConfirm(ok, remarks);
            }}
          >
            Record the check
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
