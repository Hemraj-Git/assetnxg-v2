"use client";

import Link from "next/link";
import { useState, useTransition, type ComponentProps } from "react";
import { FormProvider, useFormContext, useWatch } from "react-hook-form";
import { Boxes, ChevronLeft, ChevronRight, CircleCheck, Clock, Copy, PackagePlus, Paperclip, Pencil, Stamp, X } from "lucide-react";
import { CategoryDialog, SubCategoryDialog } from "@/components/categories/taxonomy-dialogs";
import { FormDate, FormRootError, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { ReasonDialog } from "@/components/form/reason-dialog";
import { useZodForm } from "@/components/form/use-zod-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { specDisplay } from "@/lib/assets";
import { formatDate, formatTime } from "@/lib/dates";
import { NEW, initialPick, sameAsPrevious, summaryRow, type InventoryLists, type ItemPick } from "@/lib/inventory-steps";
import { confirmDocument } from "@/lib/payment-actions";
import type { DocumentCheck } from "@/lib/payments-server";
import { fileProblem, kindForDocument } from "@/lib/procurement-files";
import type { PoDetail, Receipt } from "@/lib/purchase-orders-server";
import { inventoryPicksSchema, type InventoryPicksValues } from "@/lib/schemas/procurement-forms";
import { receiptSchema, type ReceiptValues } from "@/lib/schemas/receipt";
import {
  addInventoryCategory,
  addInventorySubCategory,
  addReceiptToInventory,
  cancelReceipt,
  saveReceipt,
  signOffReceipt,
  type InventoryLineInput,
} from "@/lib/receipt-actions";
import { cn } from "cn";
import { ProcurementFilesPanel, uploadProcurementFile } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };
/** The Procurement Executive (or Manager) receives, adds to the inventory, issues. */
export type ReceiptAccess = { canRecord: boolean };
/** The inventory (Spares & inventory), its categories and their extra
 *  fields, for "Add to inventory". */
export type InventoryChoices = InventoryLists;

const RECEIVABLE = ["issued", "acknowledged", "part_received"];

/** Goods received against one purchase order (owner's workflow, 24-11 and
 *  27-11-2026): the Executive records the delivery against the PO (with
 *  photos of the goods), marks it received, then adds the accepted goods to
 *  the inventory under a category and sub-category. */
/** Pages for the bigger jobs (the purchase file, owner 10-12-2026): when
 *  given, these buttons lead there instead of opening a window. */
export type ReceiptLinks = {
  record: string;
  change: (receiptId: string) => string;
  stock: (receiptId: string) => string;
};

export function ReceiptsSection({
  po,
  documents = [],
  access,
  inventory,
  sparesOn,
  today,
  timeZone,
  links,
  onNotice,
}: {
  links?: ReceiptLinks;
  po: PoDetail;
  /** What the vendor must provide on this order: those still to come can be
   *  recorded with the delivery (owner, 10-12-2026). */
  documents?: DocumentCheck[];
  access: ReceiptAccess;
  inventory: InventoryChoices;
  /** Spares & inventory is switched on: received goods go into it. */
  sparesOn: boolean;
  today: string;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState<{ receipt: Receipt | null } | null>(null);
  const [cancelling, setCancelling] = useState<Receipt | null>(null);
  const [stocking, setStocking] = useState<Receipt | null>(null);
  const [marking, setMarking] = useState<Receipt | null>(null);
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
      {!sparesOn && access.canRecord && (
        <Alert tone="warning" title="Spares & inventory is off.">
          Received goods are added to the inventory before they are issued. Ask an Admin to switch it on in the organisation&apos;s modules.
        </Alert>
      )}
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
                            Asset: the requester registers it once issued
                            {l.warrantyUntil ? ` · warranty until ${formatDate(l.warrantyUntil)}` : ""}
                          </span>
                        )}
                        {l.rejected > 0 && g.status === "signed" && (
                          <span className="block text-xs text-warning-ink">Replacement due for {l.rejected} rejected</span>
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
                {/* Documents now go on the PO's "Documents to receive" (owner,
                    10-12-2026); ones filed here before still open. */}
                {papers.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-text-2">Papers filed with this delivery</span>
                    <ProcurementFilesPanel table="goods_receipts" recordId={g.id} files={papers} kinds={["other"]} canAdd={false} />
                  </div>
                )}
              </div>
            )}
            {g.status === "draft" && access.canRecord && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => setMarking(g)}>
                  <Stamp aria-hidden /> Mark as received
                </Button>
                {links ? (
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={links.change(g.id)}>
                      <Pencil aria-hidden /> Change
                    </Link>
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setEditing({ receipt: g })}>
                    <Pencil aria-hidden /> Change
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setCancelling(g)}>
                  <X aria-hidden /> Cancel
                </Button>
              </div>
            )}
            {waiting.length > 0 && access.canRecord && (
              <div className="flex flex-wrap items-center gap-2">
                {links && sparesOn ? (
                  <Button size="sm" asChild>
                    <Link href={links.stock(g.id)}>
                      <Boxes aria-hidden /> Add to inventory
                    </Link>
                  </Button>
                ) : (
                  <Button size="sm" disabled={!sparesOn} onClick={() => setStocking(g)}>
                    <Boxes aria-hidden /> Add to inventory
                  </Button>
                )}
                {!sparesOn && <span className="text-xs text-text-3">Spares &amp; inventory has to be switched on first.</span>}
              </div>
            )}
          </div>
        );
      })}

      {canReceive &&
        (links ? (
          <Button variant="secondary" className="w-fit" asChild>
            <Link href={links.record}>
              <PackagePlus aria-hidden /> Record goods received
            </Link>
          </Button>
        ) : (
          <Button variant="secondary" className="w-fit" onClick={() => setEditing({ receipt: null })}>
            <PackagePlus aria-hidden /> Record goods received
          </Button>
        ))}
      {access.canRecord && drafts.length > 0 && RECEIVABLE.includes(po.status) && (
        <p className="text-xs text-text-3">Mark the delivery above as received, or cancel it, before recording another.</p>
      )}

      {editing && (
        <ReceiptDialog
          key={editing.receipt?.id ?? "new"}
          po={po}
          documents={documents.filter((d) => d.status === "pending")}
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
            setAdded((a) => ({
              categories: [...a.categories, ...(more.categories ?? [])],
              subCategories: [...a.subCategories, ...(more.subCategories ?? [])],
            }))
          }
          onClose={() => setStocking(null)}
          onDone={(n) => {
            setStocking(null);
            onNotice(n);
          }}
        />
      )}
      <ConfirmDialog
        open={marking !== null}
        onOpenChange={(o) => !o && !busy && setMarking(null)}
        title={`Mark ${marking?.code ?? ""} as received?`}
        description="The accepted goods count against the purchase order and the requester is told. This can't be undone; rejected goods stay due for a replacement."
        confirmLabel="Mark as received"
        tone="primary"
        pending={busy}
        onConfirm={() => {
          const target = marking;
          if (!target) return;
          start(async () => {
            onNotice(await signOffReceipt(target.id));
            setMarking(null);
          });
        }}
      />
      {cancelling && (
        <ReasonDialog
          title={`Cancel ${cancelling.code}?`}
          description="Nothing is added to the order or the inventory. Record it again if needed."
          label="Why?"
          required
          max={300}
          button="Cancel the receipt"
          backLabel="Back"
          destructive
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

export function ReceiptDialog({
  po,
  documents,
  receipt,
  today,
  onClose,
  onDone,
}: {
  po: PoDetail;
  /** Documents still to come from the vendor. */
  documents: DocumentCheck[];
  receipt: Receipt | null;
  today: string;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const form = useZodForm<ReceiptValues>(receiptSchema(po.lines.map((l) => l.quantity - l.receivedQuantity)), {
    receivedOn: receipt ? formatDate(receipt.receivedOn) : today,
    deliveryNoteNo: receipt?.deliveryNoteNo ?? "",
    notes: receipt?.notes ?? "",
    lines: po.lines.map((l) => {
      const g = receipt?.lines.find((x) => x.poItemId === l.id);
      return {
        poItemId: l.id,
        received: g ? String(g.received) : "",
        accepted: g ? String(g.accepted) : "",
        rejected: g ? String(g.rejected) : "",
        condition: g?.condition ?? "",
        isEquipment: l.itemType === "asset",
        warrantyUntil: g?.warrantyUntil ? formatDate(g.warrantyUntil) : "",
      };
    }),
  });
  const linesError = useFieldError("lines", form.control);
  const [pending, start] = useTransition();
  // Documents that came with this delivery, each with its file if there is
  // one (files are uploaded after the delivery is saved, as before).
  const [docs, setDocs] = useState<Record<string, { came: boolean; file: File | null }>>({});
  const setDoc = (id: string, patch: Partial<{ came: boolean; file: File | null }>) =>
    setDocs((d) => ({
      ...d,
      [id]: { came: d[id]?.came ?? false, file: d[id]?.file ?? null, ...patch },
    }));
  // Rejected on deliveries already marked received: still due, as replacements.
  const rejectedBefore = (poItemId: string) =>
    po.receipts
      .filter((g) => g.status === "signed")
      .flatMap((g) => g.lines)
      .filter((x) => x.poItemId === poItemId)
      .reduce((n, x) => n + x.rejected, 0);
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await saveReceipt({
        id: receipt?.id ?? null,
        poId: po.id,
        ...v,
      });
      if (r.error) return form.setError("root.server", { message: r.error });
      // Then the documents that came with it: their file on the document,
      // and the document marked received.
      const failed: string[] = [];
      let marked = 0;
      for (const d of documents) {
        const pick = docs[d.id];
        if (!pick?.came) continue;
        if (pick.file) {
          const problem = await uploadProcurementFile({
            table: "po_document_checks",
            recordId: d.id,
            kind: kindForDocument(d.label),
            file: pick.file,
          });
          if (problem) {
            failed.push(`${d.label}: ${problem}`);
            continue;
          }
        }
        const c = await confirmDocument(d.id, true, `Came with the delivery of ${v.receivedOn} (challan ${v.deliveryNoteNo.trim()}).`);
        if (c.error) failed.push(`${d.label}: ${c.error}`);
        else marked += 1;
      }
      if (failed.length)
        return onDone({
          error: `The delivery is recorded, but not all its documents: ${failed.join(" · ")} Add them under Documents to receive.`,
          success: null,
        });
      onDone({
        error: null,
        success: marked ? `${r.success} ${marked} ${marked === 1 ? "document" : "documents"} marked received.` : r.success,
      });
    });
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">{receipt ? `Change ${receipt.code}` : `Goods received against ${po.code}`}</DialogTitle>
            <DialogDescription>
              Check what arrived against the purchase order and the delivery note. Record any shortage or rejection with the reason. Then add photos of the
              goods and mark it received; the accepted goods are added to the inventory after that.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormDate label="Arrived on" name="receivedOn" />
              <FormText label="Delivery note (challan) no." name="deliveryNoteNo" maxLength={80} />
            </div>
            <div className="flex flex-col gap-2">
              {linesError && <p className="text-xs font-medium text-danger">{linesError}</p>}
              {po.lines.map((l, i) => {
                // A receipt counts only once it is marked received.
                const due = l.quantity - l.receivedQuantity;
                const before = rejectedBefore(l.id);
                return (
                  <fieldset key={l.id} className="flex flex-col gap-2 rounded-sm border border-border p-2.5">
                    <legend className="px-1 text-[13px] font-medium">
                      {l.lineNo}. {l.description}{" "}
                      <span className="font-normal text-text-3">
                        · {due} {l.unit} still due of {l.quantity}
                        {before > 0 ? ` (${before} rejected earlier: replacement)` : ""}
                      </span>
                    </legend>
                    <ReceiptLine index={i} description={l.description} asset={l.itemType === "asset"} />
                  </fieldset>
                );
              })}
            </div>
            <FormTextarea label="Notes" name="notes" optional rows={2} maxLength={2000} />
            {documents.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-[13px] font-medium">Documents that came with it</legend>
                <p className="-mt-1 text-xs text-text-3">
                  What the vendor must provide on this order. Tick each one in this delivery and attach it; ones that come later are added under Documents to
                  receive.
                </p>
                <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
                  {documents.map((d) => {
                    const pick = docs[d.id];
                    return (
                      <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                        <label className="flex min-w-48 flex-1 items-center gap-2 text-[13.5px]">
                          <input
                            type="checkbox"
                            checked={pick?.came ?? false}
                            onChange={(e) => setDoc(d.id, { came: e.target.checked })}
                            className="accent-(--color-primary)"
                          />
                          {d.label}
                        </label>
                        {pick?.came && <DocFile file={pick.file} onFile={(file) => setDoc(d.id, { file })} label={d.label} />}
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            )}
            <p className="text-xs text-text-3">Photos of the goods are added once the delivery is recorded.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              {receipt ? "Save" : "Record delivery"}
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

/** One line of the purchase order: received, accepted, rejected, why, warranty. */
function ReceiptLine({ index, description, asset }: { index: number; description: string; asset: boolean }) {
  const { control, register, getValues, setValue } = useFormContext<ReceiptValues>();
  const name = (k: "received" | "accepted" | "rejected" | "condition" | "warrantyUntil") => `lines.${index}.${k}` as const;
  const receivedError = useFieldError(name("received"));
  const acceptedError = useFieldError(name("accepted"));
  const rejectedError = useFieldError(name("rejected"));
  const qtyError = receivedError ?? acceptedError ?? rejectedError;
  const conditionError = useFieldError(name("condition"));
  const rejected = Number(useWatch({ control, name: name("rejected") })) > 0;
  // The three numbers are checked together, so a change to one re-checks the others.
  const deps = [name("received"), name("accepted"), name("rejected"), name("condition")];
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Qty
          label="Received"
          invalid={Boolean(qtyError)}
          {...register(name("received"), {
            onChange: (e: { target: { value: string } }) => {
              // Received fills Accepted until something is rejected.
              const x = e.target.value;
              if (x && !getValues(name("rejected"))) setValue(name("accepted"), x, { shouldDirty: true });
            },
            deps,
          })}
        />
        <Qty label="Accepted" invalid={Boolean(qtyError)} {...register(name("accepted"), { deps })} />
        <Qty label="Rejected" invalid={Boolean(qtyError)} {...register(name("rejected"), { deps })} />
      </div>
      {qtyError && <p className="text-xs font-medium text-danger">{qtyError}</p>}
      <input
        aria-label={`${description}: condition or reason`}
        placeholder={rejected ? "Why were some rejected? (needed)" : "Condition or shortage (optional)"}
        maxLength={500}
        aria-invalid={conditionError ? true : undefined}
        className={inputClass}
        {...register(name("condition"))}
      />
      {conditionError && <p className="text-xs font-medium text-danger">{conditionError}</p>}
      {asset && <FormDate label="Warranty until" name={name("warrantyUntil")} optional className="max-w-64" />}
    </>
  );
}

/** The page's lists plus what was added in the popups (no repeats), by name. */
export function mergeChoices(base: InventoryChoices, added: Pick<InventoryChoices, "categories" | "subCategories">): InventoryChoices {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const newCats = added.categories.filter((c) => !base.categories.some((x) => x.id === c.id));
  const newSubs = added.subCategories.filter((c) => !base.subCategories.some((x) => x.id === c.id));
  return {
    categories: [...base.categories, ...newCats].sort(byName),
    subCategories: [...base.subCategories, ...newSubs].sort(byName),
    items: base.items,
  };
}

type Popup = { kind: "category" } | { kind: "sub"; categoryId: string } | null;

/** Add the accepted goods of a received delivery to the inventory, one item
 *  at a time (owner, 27-11-2026): category → sub-category (either can be
 *  added in a popup) → an existing inventory item, or a new one with the
 *  sub-category's extra fields. An item can be left for later. The last
 *  step shows everything before it is added. */
export function InventoryDialog({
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
  // One form for all the items; each step checks its own item (the
  // database checks again with the sub-category's fields).
  const form = useZodForm<InventoryPicksValues>(inventoryPicksSchema(lists), {
    picks: lines.map((l) => initialPick(poLine(l.poItemId)?.description ?? "", poLine(l.poItemId)?.spareId ?? null, lists)),
  });
  const picks = (useWatch({ control: form.control, name: "picks" }) ?? []) as ItemPick[];
  const [step, setStep] = useState(0);
  const [popup, setPopup] = useState<Popup>(null);
  const [pending, start] = useTransition();
  const stepError = useFieldError(`picks.${step}`, form.control);
  const last = lines.length; // the "Check and add" step
  const set = (i: number, patch: Partial<ItemPick>) => {
    for (const [k, v] of Object.entries(patch))
      form.setValue(`picks.${i}.${k}` as `picks.${number}.later`, v as never, {
        shouldDirty: true,
      });
    form.clearErrors(`picks.${i}`);
  };
  const toAdd = picks.filter((p) => !p.later).length;
  const go = (to: number) => {
    form.clearErrors();
    setStep(to);
  };

  const next = async () => {
    set(step, { later: false });
    if (await form.trigger(`picks.${step}`)) go(step + 1);
  };
  const later = () => {
    set(step, { later: true });
    go(step + 1);
  };

  const save = form.handleSubmit(
    (v) => {
      const out: InventoryLineInput[] = [];
      for (const [i, l] of lines.entries()) {
        const p = v.picks[i];
        if (p.later) continue;
        out.push(
          p.spareId === NEW
            ? {
                receiptItemId: l.id,
                spareId: null,
                newItem: {
                  name: p.newName,
                  subCategoryId: p.subCategoryId,
                  spec: p.spec,
                },
              }
            : { receiptItemId: l.id, spareId: p.spareId, newItem: null },
        );
      }
      start(async () => {
        const r = await addReceiptToInventory(receipt.id, out);
        if (r.error) form.setError("root.server", { message: r.error });
        else onDone(r);
      });
    },
    (errors) => {
      // An item left with a problem: go back to it.
      const i = Array.isArray(errors.picks) ? errors.picks.findIndex(Boolean) : -1;
      if (i >= 0) setStep(i);
    },
  );

  const p = step < last ? picks[step] : null;
  const l = step < last ? lines[step] : null;
  const pl = l ? poLine(l.poItemId) : undefined;
  const subs = p ? lists.subCategories.filter((s) => s.categoryId === p.categoryId) : [];
  const sub = p ? lists.subCategories.find((s) => s.id === p.subCategoryId) : undefined;
  const items = p ? lists.items.filter((s) => s.subCategoryId === p.subCategoryId) : [];
  const existing = p && p.spareId !== NEW ? lists.items.find((s) => s.id === p.spareId) : undefined;
  const prev = step > 0 && step < last ? picks[step - 1] : null;
  // The request's line already has its inventory item (an earlier delivery):
  // the rest goes there too, so it can be issued (owner, 10-12-2026, after
  // PMV's replacement tables were added as "Chair"). The database refuses
  // another item.
  const fixed = pl?.spareId ? lists.items.find((s) => s.id === pl.spareId) : undefined;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && !popup && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">
              {l
                ? `Item ${step + 1} of ${lines.length} · ${l.accepted} ${pl?.unit ?? ""} ${pl?.description ?? ""}`
                : `Check and add ${receipt.code} to the inventory`}
            </DialogTitle>
            <DialogDescription>
              {l
                ? "Where it goes in Spares & inventory: the category and sub-category, then the item it adds to, or a new one. Use “Later” to leave it for another time."
                : "The stock goes up by the quantity accepted, and these can then be issued to the requester."}
            </DialogDescription>
          </DialogHeader>
          <ol aria-label="Items" className="flex gap-1.5">
            {lines.map((x, i) => (
              <li
                key={x.id}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  i === step ? "bg-primary" : i < step ? (picks[i].later ? "bg-border" : "bg-primary/40") : "bg-sunken",
                )}
              />
            ))}
            <li aria-current={step === last ? "step" : undefined} className={cn("h-1.5 flex-1 rounded-full", step === last ? "bg-primary" : "bg-sunken")} />
          </ol>

          <div className="flex flex-col gap-4">
            <FormRootError fallback={stepError} />

            {p && l && (
              <>
                {fixed && (
                  <p className="rounded-sm border border-border bg-sunken px-3 py-2.5 text-small">
                    Goes into <span className="font-medium">{fixed.label}</span>, the inventory item this request already uses, so it can be issued from there.
                  </p>
                )}
                {!fixed && prev && prev.subCategoryId && !prev.later && (
                  <div>
                    <Button size="sm" variant="secondary" onClick={() => set(step, sameAsPrevious(p, prev))}>
                      <Copy aria-hidden /> Same as the previous item
                    </Button>
                  </div>
                )}
                <div className={cn("grid gap-3 sm:grid-cols-3", fixed && "hidden")}>
                  <Choice
                    label="Category"
                    value={p.categoryId}
                    placeholder="Choose the category"
                    options={lists.categories.map((c) => ({
                      value: c.id,
                      label: c.name,
                    }))}
                    addLabel="+ New category…"
                    onChange={(v) =>
                      v === NEW
                        ? setPopup({ kind: "category" })
                        : set(step, {
                            categoryId: v,
                            subCategoryId: "",
                            spareId: NEW,
                            spec: {},
                          })
                    }
                  />
                  <Choice
                    label="Sub-category"
                    value={p.subCategoryId}
                    placeholder={p.categoryId ? "Choose the sub-category" : "Choose the category first"}
                    disabled={!p.categoryId}
                    options={subs.map((s) => ({ value: s.id, label: s.name }))}
                    addLabel="+ New sub-category…"
                    onChange={(v) =>
                      v === NEW
                        ? setPopup({ kind: "sub", categoryId: p.categoryId })
                        : set(step, {
                            subCategoryId: v,
                            spareId: NEW,
                            spec: {},
                          })
                    }
                  />
                  <Choice
                    label="Inventory item"
                    value={p.spareId}
                    placeholder=""
                    disabled={!p.subCategoryId}
                    options={items.map((s) => ({
                      value: s.id,
                      label: s.label,
                    }))}
                    addLabel="+ New item"
                    addFirst
                    onChange={(v) => set(step, { spareId: v })}
                  />
                </div>

                {p.subCategoryId && p.spareId === NEW && (
                  <div className="flex flex-col gap-3 rounded-sm border border-border p-3">
                    <FormText key={`name-${step}`} label="Name in the inventory" name={`picks.${step}.newName`} maxLength={120} />
                    {(sub?.fields.length ?? 0) > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {sub?.fields.map((f) =>
                          f.type === "date" ? (
                            <FormDate key={`${step}-${f.key}`} label={f.label} name={`picks.${step}.spec.${f.key}`} optional={!f.required} />
                          ) : (
                            <FormText
                              key={`${step}-${f.key}`}
                              label={f.label}
                              name={`picks.${step}.spec.${f.key}`}
                              optional={!f.required}
                              inputMode={f.type === "number" ? "decimal" : undefined}
                              maxLength={200}
                              suffix={f.unit ? <span className="text-small text-text-3">{f.unit}</span> : undefined}
                            />
                          ),
                        )}
                      </div>
                    ) : (
                      <p className="text-small text-text-3">{sub?.name ?? "This sub-category"} has no extra fields.</p>
                    )}
                  </div>
                )}

                {existing && (
                  <div className="flex flex-col gap-2 rounded-sm border border-border p-3 text-cell">
                    <span>
                      Stock of {existing.label}:{" "}
                      <span className="font-medium tabular-nums">
                        {existing.quantity.toLocaleString("en-IN")} → {(existing.quantity + l.accepted).toLocaleString("en-IN")}
                      </span>
                    </span>
                    {(sub?.fields.length ?? 0) > 0 && (
                      <dl className="grid gap-x-4 gap-y-1 text-small sm:grid-cols-2">
                        {sub?.fields.map((f) => (
                          <div key={f.key} className="flex gap-2">
                            <dt className="text-text-3">{f.label}</dt>
                            <dd>{specDisplay(f, existing.specValues[f.key]) || "—"}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                )}
                <p className="text-xs text-text-3">New categories and sub-categories also appear on the Categories page, for assets too.</p>
              </>
            )}

            {step === last && (
              <table className="w-full text-cell">
                <thead className="text-left text-xs text-text-3">
                  <tr>
                    <th className="pb-1 font-normal">Item</th>
                    <th className="pb-1 font-normal">Goes into</th>
                    <th className="pb-1 text-right font-normal">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((x, i) => {
                    const row = summaryRow(picks[i], x.accepted, lists);
                    const d = poLine(x.poItemId);
                    return (
                      <tr key={x.id} className={cn("border-t border-border align-top", row.later && "text-text-3")}>
                        <td className="py-1.5 pr-2">
                          <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => go(i)}>
                            {x.accepted} {d?.unit ?? ""} {d?.description ?? "—"}
                          </button>
                        </td>
                        <td className="py-1.5 pr-2">
                          {row.target}
                          {row.place && !row.later && <span className="block text-xs text-text-3">{row.place}</span>}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">{row.stock ?? (row.later ? "" : "new")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <DialogFooter>
            {step === 0 ? (
              <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
                Cancel
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={() => go(step - 1)} disabled={pending}>
                <ChevronLeft aria-hidden /> Back
              </Button>
            )}
            {step < last ? (
              <>
                <Button type="button" variant="secondary" onClick={later}>
                  Later
                </Button>
                <Button type="button" onClick={() => void next()}>
                  Next <ChevronRight aria-hidden />
                </Button>
              </>
            ) : (
              <Button type="button" loading={pending} disabled={toAdd === 0} onClick={() => void save()}>
                <Boxes aria-hidden /> {toAdd === 1 ? "Add 1 item to the inventory" : `Add ${toAdd} items to the inventory`}
              </Button>
            )}
          </DialogFooter>
        </FormProvider>
      </DialogContent>

      {popup?.kind === "category" && (
        <CategoryDialog
          category={null}
          note="It also appears on the Categories page, for assets too. Its first sub-category comes next."
          save={addInventoryCategory}
          onClose={() => setPopup(null)}
          onDone={(r) => {
            if (!r.id) return;
            onAdd({ categories: [{ id: r.id, name: r.name ?? "" }] });
            set(step, {
              categoryId: r.id,
              subCategoryId: "",
              spareId: NEW,
              spec: {},
            });
            // A new category has no sub-categories yet: add the first one now.
            setPopup({ kind: "sub", categoryId: r.id });
          }}
        />
      )}
      {popup?.kind === "sub" && (
        <SubCategoryDialog
          key={popup.categoryId}
          mode="procurement"
          sub={null}
          category={
            lists.categories.find((c) => c.id === popup.categoryId) ?? {
              id: popup.categoryId,
              name: "the category",
            }
          }
          save={(v) => addInventorySubCategory(popup.categoryId, v)}
          onClose={() => setPopup(null)}
          onDone={(r) => {
            if (!r.id) return;
            onAdd({
              subCategories: [
                {
                  id: r.id,
                  name: r.name ?? "",
                  categoryId: popup.categoryId,
                  fields: r.fields ?? [],
                },
              ],
            });
            set(step, {
              categoryId: popup.categoryId,
              subCategoryId: r.id,
              spareId: NEW,
              spec: {},
            });
            setPopup(null);
          }}
        />
      )}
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
    <label className="flex flex-col gap-1.5 text-[13px] font-medium">
      {label}
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "font-normal disabled:opacity-60")}>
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

function Qty({ label, invalid, ...input }: { label: string; invalid: boolean } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1 text-xs text-text-3">
      {label}
      <input inputMode="numeric" placeholder="0" aria-invalid={invalid ? true : undefined} className={cn(inputClass, "tabular-nums")} {...input} />
    </label>
  );
}

/** Choose one file for a document (PDF or photo); the upload happens when
 *  the delivery is saved. */
function DocFile({ file, onFile, label }: { file: File | null; onFile: (f: File | null) => void; label: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {file ? (
        <span className="flex items-center gap-1 text-small text-text-2">
          <span className="max-w-48 truncate">{file.name}</span>
          <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove the file for ${label}`} onClick={() => onFile(null)}>
            <X aria-hidden />
          </Button>
        </span>
      ) : (
        <label className="relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-2.5 text-[12.5px] font-medium hover:bg-sunken">
          <Paperclip aria-hidden className="size-3.5" /> Attach
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={`Attach ${label}`}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              e.target.value = "";
              if (!f) return;
              const p = fileProblem(f);
              setProblem(p);
              if (!p) onFile(f);
            }}
          />
        </label>
      )}
      {problem && <span className="text-xs font-medium text-danger">{problem}</span>}
    </span>
  );
}
