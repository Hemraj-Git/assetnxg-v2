"use client";

import { useState, useTransition } from "react";
import { Boxes, CircleCheck, Clock, PackagePlus, Pencil, Plus, Stamp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, TextField, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail, Receipt } from "@/lib/purchase-orders-server";
import {
  addInventoryCategory,
  addInventorySubCategory,
  addReceiptToInventory,
  cancelReceipt,
  saveReceipt,
  signOffReceipt,
  type InventoryLineInput,
  type ReceiptLineInput,
} from "@/lib/receipt-actions";
import { cn } from "cn";
import { ProcurementFilesPanel } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };
/** The Procurement Executive (or Manager) receives, adds to the inventory, issues. */
export type ReceiptAccess = { canRecord: boolean };
/** The inventory (Spares & inventory) and its categories, for "Add to inventory". */
export type InventoryChoices = {
  categories: { id: string; name: string }[];
  subCategories: { id: string; name: string; categoryId: string }[];
  items: { id: string; label: string; subCategoryId: string }[];
};

const RECEIVABLE = ["issued", "acknowledged", "part_received"];
const NEW = "__new";

/** Goods received against one purchase order (owner's workflow, 24-11 and
 *  27-11-2026): the Executive records the delivery against the PO (with
 *  photos of the goods), marks it received, then adds the accepted goods to
 *  the inventory under a category and sub-category. */
export function ReceiptsSection({
  po,
  access,
  inventory,
  today,
  timeZone,
  onNotice,
}: {
  po: PoDetail;
  access: ReceiptAccess;
  inventory: InventoryChoices;
  today: string;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState<{ receipt: Receipt | null } | null>(null);
  const [cancelling, setCancelling] = useState<Receipt | null>(null);
  const [stocking, setStocking] = useState<Receipt | null>(null);
  // Categories and sub-categories added in the dialog, until the page data has them.
  const [added, setAdded] = useState<Pick<InventoryChoices, "categories" | "subCategories">>({ categories: [], subCategories: [] });
  const lists = mergeChoices(inventory, added);
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const line = (id: string) => po.lines.find((l) => l.id === id);
  const itemName = (id: string | null) => (id ? (lists.items.find((s) => s.id === id)?.label ?? "an inventory item") : null);
  const drafts = po.receipts.filter((r) => r.status === "draft");
  const canReceive = access.canRecord && RECEIVABLE.includes(po.status) && drafts.length === 0;
  const toStock = (g: Receipt) => g.lines.filter((l) => l.accepted > 0 && !l.stocked);

  return (
    <div className="flex flex-col gap-3">
      {po.receipts.length === 0 && <p className="text-small text-text-3">Nothing received yet.</p>}
      {po.receipts.map((g) => {
        const waiting = g.status === "signed" ? toStock(g) : [];
        const photos = g.files.filter((f) => f.kind === "photo");
        const papers = g.files.filter((f) => f.kind !== "photo");
        return (
          <div key={g.id} className={cn("flex flex-col gap-2.5 rounded-sm border border-border p-3", g.status === "cancelled" && "opacity-60")}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="id">{g.code}</span>
              {g.status === "draft" ? (
                <StatusChip tone="info" icon={Clock}>
                  Not marked received yet
                </StatusChip>
              ) : g.status === "cancelled" ? (
                <StatusChip tone="neutral" icon={X}>
                  Cancelled
                </StatusChip>
              ) : waiting.length ? (
                <StatusChip tone="warning" icon={Boxes}>
                  {`Received · ${waiting.length} to add to the inventory`}
                </StatusChip>
              ) : (
                <StatusChip tone="success" icon={CircleCheck}>
                  Received · in the inventory
                </StatusChip>
              )}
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
                        {l.accepted > 0 && g.status === "signed" && (
                          <span className={cn("block text-xs", l.stocked ? "text-text-3" : "font-medium text-warning-ink")}>
                            {l.stocked
                              ? `In the inventory as ${itemName(l.spareId) ?? "an inventory item"} · ${l.stocked.by ?? "—"}, ${when(l.stocked.at)}`
                              : "Not in the inventory yet"}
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
                  ))}
              </tbody>
            </table>
            {g.notes && <p className="text-small text-text-2">{g.notes}</p>}
            {g.signedOff && (
              <p className="text-small text-text-2">
                Marked received by {g.signedOff.by ?? "—"}, {when(g.signedOff.at)}
              </p>
            )}
            {g.cancelledReason && <p className="text-small text-text-2">Cancelled: {g.cancelledReason}</p>}
            {g.status !== "cancelled" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-text-2">Photos of the goods</span>
                  <ProcurementFilesPanel table="goods_receipts" recordId={g.id} files={photos} kinds={["photo"]} canAdd={access.canRecord} photos />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-text-2">Delivery note, manual, warranty</span>
                  <ProcurementFilesPanel
                    table="goods_receipts"
                    recordId={g.id}
                    files={papers}
                    kinds={["delivery_note", "invoice", "manual", "warranty", "other"]}
                    canAdd={access.canRecord}
                  />
                </div>
              </div>
            )}
            {g.status === "draft" && access.canRecord && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => start(async () => onNotice(await signOffReceipt(g.id)))}>
                  <Stamp aria-hidden /> Mark as received
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setEditing({ receipt: g })}>
                  <Pencil aria-hidden /> Change
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCancelling(g)}>
                  <X aria-hidden /> Cancel
                </Button>
              </div>
            )}
            {waiting.length > 0 && access.canRecord && (
              <div>
                <Button size="sm" onClick={() => setStocking(g)}>
                  <Boxes aria-hidden /> Add to inventory
                </Button>
              </div>
            )}
          </div>
        );
      })}

      {canReceive && (
        <Button variant="secondary" className="w-fit" onClick={() => setEditing({ receipt: null })}>
          <PackagePlus aria-hidden /> Record goods received
        </Button>
      )}
      {access.canRecord && drafts.length > 0 && RECEIVABLE.includes(po.status) && (
        <p className="text-xs text-text-3">Mark the delivery above as received, or cancel it, before recording another.</p>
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
      {stocking && (
        <InventoryDialog
          key={stocking.id}
          po={po}
          receipt={stocking}
          lists={lists}
          onAdd={(more) =>
            setAdded((a) => ({ categories: [...a.categories, ...(more.categories ?? [])], subCategories: [...a.subCategories, ...(more.subCategories ?? [])] }))
          }
          onClose={() => setStocking(null)}
          onDone={(n) => {
            setStocking(null);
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
            Check what arrived against the purchase order and the delivery note. Record any shortage or rejection with the reason. Then add photos of the goods
            and mark it received; the accepted goods are added to the inventory after that.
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
              // A receipt counts only once it is marked received.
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
                  <input
                    aria-label={`${l.description}: condition or reason`}
                    placeholder={Number(v.rejected) > 0 ? "Why were some rejected? (needed)" : "Condition or shortage (optional)"}
                    maxLength={500}
                    value={v.condition}
                    onChange={(e) => set(i, { condition: e.target.value })}
                    aria-invalid={Number(v.rejected) > 0 && !v.condition.trim() ? true : undefined}
                    className={inputClass}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={v.isEquipment} onChange={(e) => set(i, { isEquipment: e.target.checked })} className="accent-(--color-primary)" />
                      Equipment: also register as an asset
                    </label>
                    {v.isEquipment && (
                      <input
                        aria-label={`${l.description}: warranty until`}
                        placeholder="Warranty until DD-MM-YYYY"
                        value={v.warrantyUntil}
                        onChange={(e) => set(i, { warrantyUntil: e.target.value })}
                        className={cn(inputClass, "w-56")}
                      />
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
          <p className="text-xs text-text-3">Photos of the goods, the delivery note, manual and warranty card are added once it is recorded.</p>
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
            {receipt ? "Save" : "Record delivery"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The page's lists plus what was added in the dialog (no repeats), by name. */
function mergeChoices(base: InventoryChoices, added: Pick<InventoryChoices, "categories" | "subCategories">): InventoryChoices {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const newCats = added.categories.filter((c) => !base.categories.some((x) => x.id === c.id));
  const newSubs = added.subCategories.filter((c) => !base.subCategories.some((x) => x.id === c.id));
  return {
    categories: [...base.categories, ...newCats].sort(byName),
    subCategories: [...base.subCategories, ...newSubs].sort(byName),
    items: base.items,
  };
}

/** One line's choice: category → sub-category → an existing item in it, or a new one. */
type LineChoice = { categoryId: string; subCategoryId: string; spareId: string; newName: string };

/** Add the accepted goods of a received delivery to the inventory (owner,
 *  27-11-2026): a category and sub-category for each (either can be added
 *  here), then an existing inventory item in it or a new one. */
function InventoryDialog({
  po,
  receipt,
  lists,
  onAdd,
  onClose,
  onDone,
}: {
  po: PoDetail;
  receipt: Receipt;
  lists: InventoryChoices;
  onAdd: (more: Partial<Pick<InventoryChoices, "categories" | "subCategories">>) => void;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const lines = receipt.lines.filter((l) => l.accepted > 0 && !l.stocked);
  const poLine = (id: string) => po.lines.find((l) => l.id === id);
  const [picks, setPicks] = useState<LineChoice[]>(() =>
    lines.map((l) => {
      const pl = poLine(l.poItemId);
      // A later delivery of the same line goes where the first one went.
      const known = pl?.spareId ? lists.items.find((s) => s.id === pl.spareId) : undefined;
      const sub = known ? lists.subCategories.find((s) => s.id === known.subCategoryId) : undefined;
      return { categoryId: sub?.categoryId ?? "", subCategoryId: sub?.id ?? "", spareId: known?.id ?? NEW, newName: (pl?.description ?? "").slice(0, 120) };
    }),
  );
  const [adding, setAdding] = useState<{ line: number; what: "category" | "sub"; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<LineChoice>) => setPicks((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const addToList = () => {
    if (!adding) return;
    const i = adding.line;
    start(async () => {
      if (adding.what === "category") {
        const r = await addInventoryCategory(adding.name);
        if (r.error || !r.id) return setError(r.error ?? "That didn't work. Try again.");
        onAdd({ categories: [{ id: r.id, name: r.name }] });
        set(i, { categoryId: r.id, subCategoryId: "", spareId: NEW });
      } else {
        const r = await addInventorySubCategory(picks[i].categoryId, adding.name);
        if (r.error || !r.id) return setError(r.error ?? "That didn't work. Try again.");
        onAdd({ subCategories: [{ id: r.id, name: r.name, categoryId: picks[i].categoryId }] });
        set(i, { subCategoryId: r.id, spareId: NEW });
      }
      setError(null);
      setAdding(null);
    });
  };

  const save = () => {
    const out: InventoryLineInput[] = [];
    for (const [i, l] of lines.entries()) {
      const p = picks[i];
      const label = poLine(l.poItemId)?.description ?? `Line ${i + 1}`;
      if (!p.subCategoryId) return setError(`${label}: choose the category and sub-category.`);
      if (p.spareId === NEW) {
        if (!p.newName.trim()) return setError(`${label}: enter the item's name in the inventory.`);
        out.push({ receiptItemId: l.id, spareId: null, newItem: { name: p.newName, subCategoryId: p.subCategoryId } });
      } else {
        out.push({ receiptItemId: l.id, spareId: p.spareId, newItem: null });
      }
    }
    start(async () => {
      const r = await addReceiptToInventory(receipt.id, out);
      if (r.error) setError(r.error);
      else onDone(r);
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">Add {receipt.code} to the inventory</DialogTitle>
          <DialogDescription>
            Choose where each accepted item goes in Spares &amp; inventory: its category and sub-category, then the item it adds to, or a new one. The stock goes
            up by the quantity accepted, and it can then be issued to the requester.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {error && <FormMessage tone="error">{error}</FormMessage>}
          {lines.map((l, i) => {
            const p = picks[i];
            const pl = poLine(l.poItemId);
            const subs = lists.subCategories.filter((s) => s.categoryId === p.categoryId);
            const items = lists.items.filter((s) => s.subCategoryId === p.subCategoryId);
            const addingHere = adding?.line === i ? adding : null;
            return (
              <fieldset key={l.id} className="flex flex-col gap-2 rounded-sm border border-border p-2.5">
                <legend className="px-1 text-[13px] font-medium">
                  {pl?.description ?? "—"}{" "}
                  <span className="font-normal text-text-3">
                    · {l.accepted} {pl?.unit ?? ""} accepted
                  </span>
                </legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Choice
                    label="Category"
                    value={p.categoryId}
                    placeholder="Choose the category"
                    options={lists.categories.map((c) => ({ value: c.id, label: c.name }))}
                    addLabel="+ New category…"
                    onChange={(v) => (v === NEW ? setAdding({ line: i, what: "category", name: "" }) : set(i, { categoryId: v, subCategoryId: "", spareId: NEW }))}
                  />
                  <Choice
                    label="Sub-category"
                    value={p.subCategoryId}
                    placeholder={p.categoryId ? "Choose the sub-category" : "Choose the category first"}
                    disabled={!p.categoryId}
                    options={subs.map((s) => ({ value: s.id, label: s.name }))}
                    addLabel="+ New sub-category…"
                    onChange={(v) => (v === NEW ? setAdding({ line: i, what: "sub", name: "" }) : set(i, { subCategoryId: v, spareId: NEW }))}
                  />
                  <Choice
                    label="Inventory item"
                    value={p.spareId}
                    placeholder=""
                    disabled={!p.subCategoryId}
                    options={items.map((s) => ({ value: s.id, label: s.label }))}
                    addLabel="+ New item"
                    addFirst
                    onChange={(v) => set(i, { spareId: v })}
                  />
                </div>
                {addingHere && (
                  <div className="flex flex-wrap items-end gap-2 rounded-sm bg-sunken p-2">
                    <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-text-3">
                      {addingHere.what === "category" ? "New category" : `New sub-category in ${lists.categories.find((c) => c.id === p.categoryId)?.name ?? "the category"}`}
                      <input
                        autoFocus
                        maxLength={60}
                        value={addingHere.name}
                        onChange={(e) => setAdding({ ...addingHere, name: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addToList();
                          }
                        }}
                        className={inputClass}
                      />
                    </label>
                    <Button size="sm" loading={pending} disabled={!addingHere.name.trim()} onClick={addToList}>
                      <Plus aria-hidden /> Add
                    </Button>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAdding(null)}>
                      Cancel
                    </Button>
                  </div>
                )}
                {p.subCategoryId && p.spareId === NEW && (
                  <label className="flex flex-col gap-1 text-xs text-text-3">
                    Name in the inventory
                    <input maxLength={120} value={p.newName} onChange={(e) => set(i, { newName: e.target.value })} className={inputClass} />
                  </label>
                )}
              </fieldset>
            );
          })}
          <p className="text-xs text-text-3">New categories and sub-categories also appear on the Categories page, for assets too.</p>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button type="button" loading={pending && !adding} disabled={pending} onClick={save}>
            <Boxes aria-hidden /> Add to inventory
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Choice({
  label,
  value,
  placeholder,
  options,
  addLabel,
  addFirst = false,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  options: { value: string; label: string }[];
  addLabel: string;
  /** "+ New item" is the default choice, at the top. */
  addFirst?: boolean;
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-text-3">
      {label}
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "disabled:opacity-60")}>
        {addFirst ? <option value={NEW}>{addLabel}</option> : <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        {!addFirst && <option value={NEW}>{addLabel}</option>}
      </select>
    </label>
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
          <DialogDescription>Nothing is added to the order or the inventory. Record it again if needed.</DialogDescription>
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
