"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeIndianRupee, CircleCheck, CircleX, FileText, Pencil, Receipt, Send, Stamp, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DetailDrawer, DrawerBody, DrawerFacts, DrawerHeader, DrawerSection } from "@/components/ui/detail-drawer";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { acceptMismatch, cancelInvoice, forwardInvoice, recordPayment, recordShortcoming, saveInvoice } from "@/lib/invoice-actions";
import type { InvoiceDetail, InvoiceFormPo, InvoiceMatchLine, InvoiceRow } from "@/lib/invoices-server";
import { formatAmount } from "@/lib/money";
import { INVOICE_STATUS_LABEL, INVOICE_STATUS_TONE, PAYMENT_MODE_LABEL, invoiceLineTotal, parseAmount, type InvoiceStatus, type PaymentMode } from "@/lib/procurement";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { SimpleDialog } from "../purchase-orders/po-view";

export type InvoiceTab = "check" | "accounts" | "paid" | "all";

const TAB_LABEL: Record<InvoiceTab, string> = { check: "To check", accounts: "With Accounts", paid: "Paid", all: "All" };

const INVOICE_ICON: Record<InvoiceStatus, LucideIcon> = {
  received: FileText,
  mismatch: TriangleAlert,
  verified: CircleCheck,
  forwarded: Send,
  paid: BadgeIndianRupee,
  cancelled: CircleX,
};

export function InvoiceChip({ status }: { status: InvoiceStatus }) {
  return (
    <StatusChip tone={INVOICE_STATUS_TONE[status]} icon={INVOICE_ICON[status]}>
      {INVOICE_STATUS_LABEL[status]}
    </StatusChip>
  );
}

export type InvoiceAccess = {
  /** The Procurement Executive or Manager: record, check, send to Accounts. */
  canRecord: boolean;
  /** The Procurement Manager: accept an invoice that doesn't match. */
  isManager: boolean;
  /** Accounts: record payments. */
  isAccounts: boolean;
};

type Notice = { error: string | null; success: string | null };
type Dialogs = "change" | "shortcoming" | "accept" | "forward" | "pay" | "cancel" | null;

export function InvoiceView({
  rows,
  total,
  params,
  view,
  counts,
  open,
  newFor,
  currency,
  timeZone,
  today,
  access,
}: {
  rows: InvoiceRow[];
  total: number;
  params: TableParams;
  view: InvoiceTab;
  counts: Record<InvoiceTab, number>;
  open: InvoiceDetail | null;
  /** The purchase order a new invoice is being recorded for (?new=). */
  newFor: InvoiceFormPo | null;
  currency: string;
  timeZone: string;
  /** Today, DD-MM-YYYY (the default payment date). */
  today: string;
  access: InvoiceAccess;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [busy, start] = useTransition();

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    start(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  };
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const finish = (r: Notice) => {
    setNotice(r);
    if (!r.error) setDialog(null);
  };

  const columns: ColumnDef<InvoiceRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "vendor",
      header: "Vendor",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{row.original.vendorName}</span>
          <span className="truncate text-small text-text-3">Their no. {row.original.vendorInvoiceNo}</span>
        </span>
      ),
    },
    { id: "po", header: "Purchase order", meta: { priority: 2 }, cell: ({ row }) => <span className="id text-text-2">{row.original.poCode}</span> },
    { id: "date", header: "Dated", meta: { priority: 3 }, cell: ({ row }) => <span className="tabular-nums text-text-2">{formatDate(row.original.invoiceDate)}</span> },
    {
      id: "total",
      header: `Total (${currency})`,
      meta: { priority: 1, align: "end" },
      cell: ({ row }) => (
        <span className="flex flex-col items-end tabular-nums">
          {formatAmount(row.original.total)}
          {row.original.paid > 0 && row.original.status !== "paid" && <span className="text-xs text-text-3">{formatAmount(row.original.total - row.original.paid)} due</span>}
        </span>
      ),
    },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <InvoiceChip status={row.original.status} /> },
  ];

  const due = open ? Math.max(0, open.total - open.payments.reduce((s, p) => s + p.amount, 0)) : 0;

  return (
    <>
      {(notice.error || notice.success) && <FormMessage tone={notice.error ? "error" : "success"}>{notice.error ?? notice.success}</FormMessage>}

      <nav aria-label="Invoice views" className="flex gap-1 overflow-x-auto border-b border-border">
        {(["check", "accounts", "paid", "all"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => go({ view: v, page: null, open: null })}
            className={cn(
              "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
              view === v ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
            )}
          >
            {TAB_LABEL[v]}
            <span className="rounded-xs bg-sunken px-1.5 text-xs leading-[18px] text-text-2 tabular-nums">{formatCount(counts[v])}</span>
          </button>
        ))}
      </nav>

      <DataTable
        id="invoices"
        noun={{ one: "invoice", many: "invoices" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={{ sortable: ["code", "vendor", "date", "total", "status"], sort: "date", dir: "desc" }}
        searchPlaceholder="Search number, vendor, their number or purchase order"
        openRowId={open?.id ?? null}
        onOpenRow={(r) => go({ open: open?.id === r.id ? null : r.id })}
        empty={<TableMessage icon={Receipt}>No invoices here. Record one from its purchase order.</TableMessage>}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <span className="justify-self-end">
              <InvoiceChip status={r.status} />
            </span>
            <span className="col-span-2 text-sm font-medium">{r.vendorName}</span>
            <span className="col-span-2 text-small text-text-2 tabular-nums">
              {r.poCode} · {formatDate(r.invoiceDate)} · {currency} {formatAmount(r.total)}
            </span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go({ open: null })} width={640}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.vendorName}
              chips={<InvoiceChip status={open.status} />}
              actions={
                <>
                  {access.canRecord && open.status === "verified" && (
                    <Button onClick={() => setDialog("forward")}>
                      <Send aria-hidden /> Send to Accounts
                    </Button>
                  )}
                  {access.isAccounts && open.status === "forwarded" && (
                    <Button onClick={() => setDialog("pay")}>
                      <BadgeIndianRupee aria-hidden /> Record payment
                    </Button>
                  )}
                  {access.isManager && open.status === "mismatch" && (
                    <Button variant="secondary" onClick={() => setDialog("accept")}>
                      <Stamp aria-hidden /> Accept as it is
                    </Button>
                  )}
                  {access.canRecord && open.status === "mismatch" && (
                    <Button variant="secondary" onClick={() => setDialog("shortcoming")}>
                      <Send aria-hidden /> Note what was sent to the vendor
                    </Button>
                  )}
                  {access.canRecord && (open.status === "received" || open.status === "mismatch") && (
                    <Button variant="secondary" onClick={() => setDialog("change")}>
                      <Pencil aria-hidden /> Change
                    </Button>
                  )}
                  {access.canRecord && open.status !== "paid" && open.status !== "cancelled" && open.payments.length === 0 && (
                    <Button variant="ghost" onClick={() => setDialog("cancel")}>
                      <X aria-hidden /> Cancel
                    </Button>
                  )}
                </>
              }
            />
            <DrawerBody>
              {open.mismatches.length > 0 && open.status !== "cancelled" && (
                <DrawerSection title={open.acceptedReason ? "Didn't match (accepted)" : "Doesn't match"}>
                  <ul role={open.acceptedReason ? undefined : "alert"} className="flex flex-col gap-1.5 rounded-sm border border-warning/40 bg-warning-tint px-3 py-2 text-small text-warning-ink">
                    {open.mismatches.map((m) => (
                      <li key={m} className="flex gap-2">
                        <TriangleAlert aria-hidden className="mt-0.5 size-3.5 flex-none" />
                        {m}
                      </li>
                    ))}
                  </ul>
                  {!open.acceptedReason && open.status === "mismatch" && (
                    <p className="text-small text-text-2">
                      Tell the vendor what&apos;s wrong and record it here, then change the invoice when they send a corrected one. The Procurement Manager can accept it as it is.
                    </p>
                  )}
                </DrawerSection>
              )}
              <DrawerSection title="Invoice">
                <DrawerFacts
                  items={[
                    { label: "Their number", value: open.vendorInvoiceNo },
                    { label: "Dated", value: formatDate(open.invoiceDate) },
                    { label: "Purchase order", value: <Link href={`/admin/procurement/purchase-orders?open=${open.poId}&view=all`}>{open.poCode}</Link> },
                    {
                      label: "Total",
                      value: `${currency} ${formatAmount(open.total)} (${formatAmount(open.subtotal)} + ${formatAmount(open.tax)} tax)${Math.abs(open.statedTotal - open.total) > 1 ? ` · printed ${formatAmount(open.statedTotal)}` : ""}`,
                    },
                    ...(open.shortcomingNote
                      ? [{ label: "Sent to the vendor", value: `${open.shortcomingSentOn ? `${formatDate(open.shortcomingSentOn)}: ` : ""}${open.shortcomingNote}` }]
                      : []),
                    ...(open.acceptedReason ? [{ label: "Accepted as it is", value: `${open.acceptedReason} (${open.acceptedByName ?? "—"})` }] : []),
                    ...(open.forwardedAt ? [{ label: "Sent to Accounts", value: `${when(open.forwardedAt)} by ${open.forwardedByName ?? "—"}` }] : []),
                    ...(open.cancelledReason ? [{ label: "Cancelled because", value: open.cancelledReason }] : []),
                  ]}
                />
              </DrawerSection>
              <DrawerSection title="Checked against the order and what was received">
                <MatchTable lines={open.lines.filter((l) => l.quantity > 0)} currency={currency} />
              </DrawerSection>
              {(open.status === "forwarded" || open.status === "paid" || open.payments.length > 0) && (
                <DrawerSection title="Payments">
                  {open.payments.length === 0 ? (
                    <p className="text-small text-text-2">Nothing paid yet. {currency} {formatAmount(due)} is due.</p>
                  ) : (
                    <ul className="flex flex-col divide-y divide-border text-[13.5px]">
                      {open.payments.map((p) => (
                        <li key={p.id} className="flex items-baseline justify-between gap-3 py-1.5">
                          <span>
                            {formatDate(p.paidOn)} · {PAYMENT_MODE_LABEL[p.mode]}
                            {p.reference && <span className="text-text-2"> · {p.reference}</span>}
                            <span className="block text-xs text-text-3">Recorded by {p.recordedByName ?? "—"}</span>
                          </span>
                          <span className="tabular-nums">{formatAmount(p.amount)}</span>
                        </li>
                      ))}
                      {due > 0 && (
                        <li className="flex justify-between py-1.5 font-medium">
                          <span>Still due</span>
                          <span className="tabular-nums">{formatAmount(due)}</span>
                        </li>
                      )}
                    </ul>
                  )}
                </DrawerSection>
              )}
              <DrawerSection title="The invoice copy">
                <p className="text-small text-text-2">
                  Keep the scanned invoice on the purchase order&apos;s files (kind &ldquo;Invoice&rdquo;):{" "}
                  <Link href={`/admin/procurement/purchase-orders?open=${open.poId}&view=all`}>open {open.poCode}</Link>.
                </p>
              </DrawerSection>
            </DrawerBody>
          </>
        )}
      </DetailDrawer>

      {newFor && (
        <InvoiceForm
          key={`new-${newFor.id}`}
          po={newFor}
          invoice={null}
          currency={currency}
          pending={busy}
          onClose={() => go({ new: null })}
          onSave={(v) =>
            start(async () => {
              const r = await saveInvoice({ id: null, poId: newFor.id, ...v });
              setNotice(r);
              if (!r.error) go({ new: null, view: "check", page: null, open: r.id ?? null });
            })
          }
        />
      )}
      {open && dialog === "change" && (
        <InvoiceForm
          key={`change-${open.id}`}
          po={{ id: open.poId, code: open.poCode, vendorName: open.vendorName, lines: open.lines }}
          invoice={open}
          currency={currency}
          pending={busy}
          onClose={() => setDialog(null)}
          onSave={(v) => start(async () => finish(await saveInvoice({ id: open.id, poId: open.poId, ...v })))}
        />
      )}
      {open && dialog === "shortcoming" && (
        <SimpleDialog
          title="What was sent to the vendor?"
          description="The app can't email yet: tell the vendor what's wrong by email or phone, then note it here. Today's date is kept with it."
          fields={[{ key: "note", label: "What you told them", initial: open.mismatches.join("\n"), required: true, multiline: true }]}
          button="Save"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await recordShortcoming(open.id, v.note)))}
        />
      )}
      {open && dialog === "accept" && (
        <SimpleDialog
          title={`Accept ${open.code} as it is?`}
          description="It is then treated as verified and can go to Accounts. The reason is kept with the invoice."
          fields={[{ key: "why", label: "Why is it accepted?", initial: "", required: true, multiline: true }]}
          button="Accept"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await acceptMismatch(open.id, v.why)))}
        />
      )}
      {open && dialog === "forward" && (
        <SimpleDialog
          title={`Send ${open.code} to Accounts?`}
          description={`Accounts are told and can record the payment of ${currency} ${formatAmount(open.total)}. Hand over the paper invoice as usual.`}
          fields={[]}
          button="Send to Accounts"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => start(async () => finish(await forwardInvoice(open.id)))}
        />
      )}
      {open && dialog === "pay" && (
        <PaymentDialog
          code={open.code}
          due={due}
          currency={currency}
          today={today}
          pending={busy}
          onClose={() => setDialog(null)}
          onSave={(v) => start(async () => finish(await recordPayment({ id: open.id, ...v })))}
        />
      )}
      {open && dialog === "cancel" && (
        <SimpleDialog
          title={`Cancel ${open.code}?`}
          description="For an invoice recorded by mistake or replaced by the vendor. What it billed is freed for another invoice."
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Cancel the invoice"
          destructive
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await cancelInvoice(open.id, v.why)))}
        />
      )}
    </>
  );
}

/** Each billed line beside the order and what was accepted; differences flagged. */
function MatchTable({ lines, currency }: { lines: InvoiceMatchLine[]; currency: string }) {
  if (lines.length === 0) return <p className="text-small text-text-2">No lines billed.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-cell">
        <thead className="text-left text-xs text-text-3">
          <tr>
            <th className="pb-1 font-normal">Item</th>
            <th className="pb-1 text-right font-normal">Billed</th>
            <th className="pb-1 text-right font-normal">Accepted</th>
            <th className="pb-1 text-right font-normal">Each</th>
            <th className="pb-1 text-right font-normal">Amount ({currency})</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const over = l.quantity + l.billedBefore > l.accepted;
            const price = l.unitPrice !== l.poPrice;
            const tax = l.taxPercent !== l.poTax;
            return (
              <tr key={l.poItemId} className="border-t border-border align-top">
                <td className="py-1.5 pr-2">
                  {l.lineNo}. {l.description}
                  <span className="block text-xs text-text-3">
                    Ordered {l.ordered} {l.unit}
                    {l.billedBefore > 0 && ` · ${l.billedBefore} billed on other invoices`}
                  </span>
                </td>
                <td className={cn("py-1.5 text-right tabular-nums", over && "font-medium text-warning-ink")}>{l.quantity}</td>
                <td className="py-1.5 text-right tabular-nums">{l.accepted}</td>
                <td className={cn("py-1.5 text-right tabular-nums", (price || tax) && "font-medium text-warning-ink")}>
                  {formatAmount(l.unitPrice)}
                  {l.taxPercent > 0 && <span className="block text-xs">+{l.taxPercent}%</span>}
                  {(price || tax) && (
                    <span className="block text-xs text-text-3">
                      Order: {formatAmount(l.poPrice)}
                      {l.poTax > 0 && ` +${l.poTax}%`}
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right tabular-nums">{formatAmount(invoiceLineTotal(l.quantity, l.unitPrice, l.taxPercent))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type LineDraft = { quantity: string; unitPrice: string; taxPercent: string };
const num = (s: string) => {
  const n = Number(s.replace(/[,\s₹%]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

function InvoiceForm({
  po,
  invoice,
  currency,
  pending,
  onClose,
  onSave,
}: {
  po: InvoiceFormPo;
  invoice: InvoiceDetail | null;
  currency: string;
  pending: boolean;
  onClose: () => void;
  onSave: (v: { vendorInvoiceNo: string; invoiceDate: string; statedTotal: string; lines: { poItemId: string; quantity: string; unitPrice: string; taxPercent: string }[] }) => void;
}) {
  const [no, setNo] = useState(invoice?.vendorInvoiceNo ?? "");
  const [date, setDate] = useState(invoice ? formatDate(invoice.invoiceDate) : "");
  const [stated, setStated] = useState(invoice ? String(invoice.statedTotal) : "");
  // A new invoice starts by billing what was accepted and not yet billed, at the order's prices.
  const [lines, setLines] = useState<Record<string, LineDraft>>(() =>
    Object.fromEntries(
      po.lines.map((l) => [
        l.poItemId,
        {
          quantity: String(invoice ? l.quantity : Math.max(0, l.accepted - l.billedBefore)),
          unitPrice: String(l.unitPrice),
          taxPercent: String(l.taxPercent),
        },
      ]),
    ),
  );
  const set = (id: string, patch: Partial<LineDraft>) => setLines((all) => ({ ...all, [id]: { ...all[id], ...patch } }));
  const worked = po.lines.reduce((s, l) => s + invoiceLineTotal(num(lines[l.poItemId].quantity), num(lines[l.poItemId].unitPrice), num(lines[l.poItemId].taxPercent)), 0);
  const statedN = parseAmount(stated);
  const totalOff = typeof statedN === "number" && Math.abs(statedN - worked) > 1;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">{invoice ? `Change ${invoice.code}` : `Record an invoice for ${po.code}`}</DialogTitle>
          <DialogDescription>
            {po.vendorName}. Enter what the invoice bills, as printed. It is checked against the purchase order and what was accepted on receipt.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Their invoice number" name="inv-no" maxLength={80} value={no} onChange={(e) => setNo(e.target.value)} />
            <TextField label="Invoice date" name="inv-date" placeholder="DD-MM-YYYY" value={date} onChange={(e) => setDate(e.target.value)} />
            <TextField label="Total as printed" name="inv-total" inputMode="decimal" suffix={currency} value={stated} onChange={(e) => setStated(e.target.value)} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-cell">
              <thead className="text-left text-xs text-text-3">
                <tr>
                  <th className="pb-1 font-normal">Item</th>
                  <th className="pb-1 font-normal">Billed</th>
                  <th className="pb-1 font-normal">Each ({currency})</th>
                  <th className="pb-1 font-normal">Tax %</th>
                  <th className="pb-1 text-right font-normal">Amount</th>
                </tr>
              </thead>
              <tbody>
                {po.lines.map((l) => {
                  const d = lines[l.poItemId];
                  const over = num(d.quantity) + l.billedBefore > l.accepted;
                  const priceOff = num(d.unitPrice) !== l.poPrice;
                  const taxOff = num(d.taxPercent) !== l.poTax;
                  return (
                    <tr key={l.poItemId} className="border-t border-border align-top">
                      <td className="py-1.5 pr-2">
                        {l.lineNo}. {l.description}
                        <span className="block text-xs text-text-3">
                          Ordered {l.ordered} {l.unit} · accepted {l.accepted}
                          {l.billedBefore > 0 && ` · ${l.billedBefore} billed before`}
                        </span>
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          aria-label={`Line ${l.lineNo} quantity billed`}
                          inputMode="decimal"
                          value={d.quantity}
                          onChange={(e) => set(l.poItemId, { quantity: e.target.value })}
                          aria-invalid={over && num(d.quantity) > 0 ? true : undefined}
                          className={cn(inputClass, "h-8 w-20 text-right tabular-nums")}
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          aria-label={`Line ${l.lineNo} price each`}
                          inputMode="decimal"
                          value={d.unitPrice}
                          onChange={(e) => set(l.poItemId, { unitPrice: e.target.value })}
                          aria-invalid={priceOff ? true : undefined}
                          className={cn(inputClass, "h-8 w-28 text-right tabular-nums")}
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          aria-label={`Line ${l.lineNo} tax percent`}
                          inputMode="decimal"
                          value={d.taxPercent}
                          onChange={(e) => set(l.poItemId, { taxPercent: e.target.value })}
                          aria-invalid={taxOff ? true : undefined}
                          className={cn(inputClass, "h-8 w-16 text-right tabular-nums")}
                        />
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {formatAmount(invoiceLineTotal(num(d.quantity), num(d.unitPrice), num(d.taxPercent)))}
                        {(over && num(d.quantity) > 0) || priceOff || taxOff ? (
                          <span className="block text-xs text-warning-ink">
                            {[over && num(d.quantity) > 0 && "more than accepted", priceOff && `order: ${formatAmount(l.poPrice)}`, taxOff && `order tax ${l.poTax}%`]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t border-border">
                  <td colSpan={4} className="py-1.5 text-right font-semibold">
                    Total of the lines, with tax
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">{formatAmount(worked)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {totalOff && (
            <p className="text-small text-warning-ink">
              The printed total ({formatAmount(statedN as number)}) differs from the lines by more than {currency} 1. Check the lines, or save it and it will show as not matching.
            </p>
          )}
          <p className="text-small text-text-3">Leave a line at 0 if this invoice doesn&apos;t bill it.</p>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={pending}
            onClick={() =>
              onSave({
                vendorInvoiceNo: no,
                invoiceDate: date,
                statedTotal: stated,
                lines: po.lines.map((l) => ({ poItemId: l.poItemId, ...lines[l.poItemId] })),
              })
            }
          >
            Save and check
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({
  code,
  due,
  currency,
  today,
  pending,
  onClose,
  onSave,
}: {
  code: string;
  due: number;
  currency: string;
  today: string;
  pending: boolean;
  onClose: () => void;
  onSave: (v: { paidOn: string; mode: PaymentMode; reference: string; amount: string }) => void;
}) {
  const [paidOn, setPaidOn] = useState(today);
  const [mode, setMode] = useState<PaymentMode>("neft");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(due.toFixed(2));
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Payment for {code}</DialogTitle>
          <DialogDescription>
            {currency} {formatAmount(due)} is due. Record a part payment by changing the amount.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <TextField label="Paid on" name="pay-on" placeholder="DD-MM-YYYY" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          <SelectField
            label="How"
            name="pay-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as PaymentMode)}
            options={(Object.keys(PAYMENT_MODE_LABEL) as PaymentMode[]).map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))}
          />
          <TextField label="Reference" name="pay-ref" optional placeholder="UTR or cheque number" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} />
          <TextField label="Amount" name="pay-amount" inputMode="decimal" suffix={currency} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" loading={pending} onClick={() => onSave({ paidOn, mode, reference, amount })}>
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
