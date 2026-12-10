"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeCheck, Check, CircleCheck, CircleSlash, CircleX, Download, FileText, Hourglass, Mail, PackageCheck, Pencil, Send, Truck, Undo2, X, type LucideIcon } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DetailDrawer, DrawerFacts, DrawerHeader, DrawerSection, DrawerTabs, StageBar } from "@/components/ui/detail-drawer";
import { purchaseStages } from "@/lib/procurement-stages";
import { DateField } from "@/components/ui/date-field";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { cancelPurchaseOrder, decidePurchaseOrder, issuePurchaseOrder, submitPurchaseOrder, updatePurchaseOrder } from "@/lib/po-actions";
import { APPROVAL_STATUS_LABEL, PO_STATUS_LABEL, PO_STATUS_TONE, type ApprovalStatus, type PoStatus } from "@/lib/procurement";
import type { PoDetail, PoRow } from "@/lib/purchase-orders-server";
import type { SchedulePart } from "@/lib/payments";
import type { DocumentCheck, Evaluation, PaymentRow } from "@/lib/payments-server";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { ProcurementFilesPanel } from "../procurement-files-panel";
import { KindChip } from "../requisition-chip";
import { DocumentsSection } from "./documents-section";
import { EvaluationSection } from "./evaluation-section";
import { IssueSection } from "./issue-section";
import { PaymentSection, type PaymentPlan } from "./payment-section";
import { SimpleDialog } from "./po-dialogs";
import { PoTerms, type PoTermChoices } from "./po-terms";
import { ServiceSection } from "./service-section";
import { VendorUpdates } from "./vendor-updates";
import { ReceiptsSection, type InventoryChoices, type ReceiptAccess } from "./receipts-section";

const PO_ICON: Record<PoStatus, LucideIcon> = {
  draft: FileText,
  pending_approval: Hourglass,
  approved: BadgeCheck,
  issued: Send,
  acknowledged: Mail,
  part_received: Truck,
  received: PackageCheck,
  closed: CircleCheck,
  cancelled: CircleX,
};

export function PoChip({ status }: { status: PoStatus }) {
  return (
    <StatusChip tone={PO_STATUS_TONE[status]} icon={PO_ICON[status]}>
      {PO_STATUS_LABEL[status]}
    </StatusChip>
  );
}

const STEP_ICON: Record<ApprovalStatus, LucideIcon> = {
  waiting: Hourglass,
  pending: Hourglass,
  approved: CircleCheck,
  sent_back: Undo2,
  rejected: CircleX,
  cancelled: CircleSlash,
};

type Notice = { error: string | null; success: string | null };
// The vendor confirming the order is a vendor update ("Confirmed the order"; the old "ack"
// dialog had no button and was removed, 10-12-2026).
type Dialogs = "change" | "issue" | "cancel" | "approve" | "send_back" | null;

/** The open order's payments, documents and evaluation (owner, 01-12-2026). */
export type PoExtras = {
  schedule: SchedulePart[];
  payments: PaymentRow[];
  documents: DocumentCheck[];
  evaluation: Evaluation | null;
  /** The vendor's average over its other orders. */
  previous: { average: number; count: number } | null;
};

// Before it goes to the vendor, nothing can be received.
const NOT_SENT: readonly PoStatus[] = ["draft", "pending_approval", "approved", "cancelled"];

export function PoView({
  rows,
  total,
  params,
  view,
  counts,
  open,
  currency,
  timeZone,
  canAct,
  isPm,
  today,
  receiptAccess,
  inventory,
  sparesOn,
  termChoices,
  extras,
  plans,
  me,
  todayIsoDate,
}: {
  rows: PoRow[];
  total: number;
  params: TableParams;
  view: "open" | "all";
  counts: { open: number; all: number };
  open: PoDetail | null;
  currency: string;
  timeZone: string;
  /** The Procurement Executive or Manager: sends it to the vendor, records the acknowledgement. */
  canAct: boolean;
  /** The Procurement Manager: generates, changes, sends to Accounts, cancels. */
  isPm: boolean;
  /** Today, DD-MM-YYYY (the default acknowledgement and arrival date). */
  today: string;
  receiptAccess: ReceiptAccess;
  /** Categories, sub-categories and inventory items, for "Add to inventory". */
  inventory: InventoryChoices;
  /** Spares & inventory is switched on. */
  sparesOn: boolean;
  /** PO term templates and checklist items, for "Change terms". */
  termChoices: PoTermChoices;
  extras: PoExtras;
  /** Payment plans a schedule can start from. */
  plans: PaymentPlan[];
  me: string;
  /** Today, ISO, in the client's time zone. */
  todayIsoDate: string;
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

  const columns: ColumnDef<PoRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    { id: "vendor", header: "Vendor", meta: { priority: 0 }, cell: ({ row }) => <span className="font-medium">{row.original.vendorName}</span> },
    {
      id: "for",
      header: "For",
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{row.original.title}</span>
          <span className="id text-small text-text-3">{row.original.requisitionCode}</span>
        </span>
      ),
    },
    {
      id: "kind",
      header: "Type",
      meta: { priority: 2 },
      cell: ({ row }) => <KindChip kind={row.original.kind} />,
    },
    { id: "total", header: `Total (${currency})`, meta: { priority: 1, align: "end" }, cell: ({ row }) => <span className="tabular-nums">{formatAmount(row.original.total)}</span> },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <PoChip status={row.original.status} /> },
    {
      id: "raised",
      header: "Deliver by",
      meta: { priority: 3 },
      cell: ({ row }) => <span className="tabular-nums text-text-2">{row.original.deliverBy ? formatDate(row.original.deliverBy) : "—"}</span>,
    },
  ];

  const finish = (r: Notice) => {
    setNotice(r);
    if (!r.error) setDialog(null);
  };

  return (
    <>
      <NoticeToast notice={notice} />

      <nav aria-label="Purchase order views" className="flex gap-1 overflow-x-auto border-b border-border">
        {(["open", "all"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => go({ view: v === "open" ? null : v, page: null, open: null })}
            className={cn(
              "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
              view === v ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
            )}
          >
            {v === "open" ? "Going ahead" : "All"}
            <span className="rounded-xs bg-sunken px-1.5 text-xs leading-[18px] text-text-2 tabular-nums">{formatCount(counts[v])}</span>
          </button>
        ))}
      </nav>

      <DataTable
        id="purchase-orders"
        noun={{ one: "purchase order", many: "purchase orders" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={{ sortable: ["code", "vendor", "total", "status", "raised"], sort: "raised", dir: "desc" }}
        searchPlaceholder="Search number, vendor or requisition"
        openRowId={open?.id ?? null}
        onOpenRow={(r) => router.push(`/admin/procurement/${encodeURIComponent(r.requisitionCode)}`)}
        empty={<TableMessage icon={FileText}>No purchase orders yet. The Procurement Manager generates one once a requisition has every approval.</TableMessage>}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <span className="justify-self-end">
              <PoChip status={r.status} />
            </span>
            <span className="col-span-2 text-sm font-medium">{r.vendorName}</span>
            <span className="col-span-2 text-small text-text-2 tabular-nums">
              {r.requisitionCode} · {currency} {formatAmount(r.total)}
            </span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go({ open: null })} layout="wide">
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.vendorName}
              stages={open.requisitionStatus ? <StageBar label="Where it stands" stages={purchaseStages(open.requisitionStatus, open.status)} /> : undefined}
              chips={
                <>
                  <PoChip status={open.status} />
                  <KindChip kind={open.kind} />
                </>
              }
              actions={
                <>
                  {isPm && open.status === "draft" && (
                    <>
                      <Button disabled={busy} onClick={() => start(async () => setNotice(await submitPurchaseOrder(open.id)))}>
                        <Send aria-hidden /> Send to Accounts
                      </Button>
                      <Button variant="secondary" onClick={() => setDialog("change")}>
                        <Pencil aria-hidden /> Change
                      </Button>
                    </>
                  )}
                  {open.myApprovalId && open.status === "pending_approval" && (
                    <>
                      <Button onClick={() => setDialog("approve")}>
                        <Check aria-hidden /> Approve
                      </Button>
                      <Button variant="secondary" onClick={() => setDialog("send_back")}>
                        <Undo2 aria-hidden /> Send back
                      </Button>
                    </>
                  )}
                  {canAct && open.status === "approved" && (
                    <Button onClick={() => setDialog("issue")}>
                      <Send aria-hidden /> Send to the vendor
                    </Button>
                  )}
                  <Button variant="secondary" asChild>
                    <a href={`/print/purchase-orders/${open.id}/pdf`}>
                      <Download aria-hidden /> PDF
                    </a>
                  </Button>
                  {isPm && ["draft", "pending_approval", "approved", "issued", "acknowledged"].includes(open.status) && (
                    <Button variant="ghost" onClick={() => setDialog("cancel")}>
                      <X aria-hidden /> Cancel
                    </Button>
                  )}
                </>
              }
            />
            {/* Owner, 10-12-2026: a wide window with the stages on top and the
                parts in tabs, instead of thirteen sections in a drawer. */}
            <DrawerTabs
              key={open.id}
              tabs={[
                { id: "overview", label: "Order", content: <>
              <DrawerSection title="Purchase order">
                <DrawerFacts
                  items={[
                    {
                      label: "For",
                      value: (
                        <Link href={`/admin/procurement/requisitions?open=${open.requisitionId}&view=all`}>
                          {open.requisitionCode} · {open.title}
                        </Link>
                      ),
                    },
                    { label: "Department", value: `${open.departmentName} · ${open.requesterName}` },
                    { label: "Quotation", value: open.quotationCode },
                    { label: "Vendor", value: [open.vendor.contactPerson, open.vendor.phone, open.vendor.email].filter(Boolean).join(" · ") || "—" },
                    { label: "Deliver to", value: open.deliveryAddress ?? (isPm && open.status === "draft" ? "Not set. Add it with Change." : "Not set") },
                    { label: "Deliver by", value: open.deliverBy ? formatDate(open.deliverBy) : "—" },
                    ...(open.issuedAt ? [{ label: "Sent to the vendor", value: `${when(open.issuedAt)} by ${open.issuedByName ?? "—"} · to ${open.sentTo ?? "—"}` }] : []),
                    ...(open.acknowledgedOn
                      ? [{ label: "Acknowledged", value: `${formatDate(open.acknowledgedOn)}${open.acknowledgementRef ? ` · ref ${open.acknowledgementRef}` : ""}` }]
                      : []),
                    ...(open.cancelledReason ? [{ label: "Cancelled because", value: open.cancelledReason }] : []),
                  ]}
                />
              </DrawerSection>
              <DrawerSection title={`Items (${open.lines.length})`}>
                <table className="w-full text-cell">
                  <thead className="text-left text-xs text-text-3">
                    <tr>
                      <th className="pb-1 font-normal">Item</th>
                      <th className="pb-1 text-right font-normal">Qty</th>
                      <th className="pb-1 text-right font-normal">Each</th>
                      <th className="pb-1 text-right font-normal">Amount ({currency})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {open.lines.map((l) => (
                      <tr key={l.id} className="border-t border-border align-top">
                        <td className="py-1.5 pr-2">
                          {l.description}
                          {l.specs && <span className="block text-small text-text-3">{l.specs}</span>}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {l.quantity} {l.unit}
                          {l.receivedQuantity > 0 && <span className="block text-xs text-text-3">{l.receivedQuantity} received</span>}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {formatAmount(l.unitPrice)}
                          {l.taxPercent > 0 && <span className="block text-xs text-text-3">+{l.taxPercent}%</span>}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">{formatAmount(l.lineTotal)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-border">
                      <td colSpan={3} className="py-1.5 text-right text-text-2">Before tax · tax</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {formatAmount(open.subtotal)} · {formatAmount(open.tax)}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={3} className="py-1.5 text-right font-semibold">Total</td>
                      <td className="py-1.5 text-right font-semibold tabular-nums">{formatAmount(open.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </DrawerSection>
                  </> },
                { id: "payment", label: "Payment", content: <>
              <DrawerSection title="Payment schedule">
                <PaymentSection
                  key={open.id}
                  po={open}
                  schedule={extras.schedule}
                  payments={extras.payments}
                  plans={plans}
                  isPm={isPm}
                  currency={currency}
                  today={todayIsoDate}
                  onNotice={setNotice}
                />
              </DrawerSection>
              <DrawerSection title="Accounts approval">
                {open.approvals.length === 0 ? (
                  <p className="text-small text-text-3">
                    {open.status === "draft" ? "Not sent to Accounts yet." : "No approval was needed."}
                  </p>
                ) : (
                  <ol className="flex flex-col gap-2.5">
                    {open.approvals.map((a) => (
                      <li key={a.id} className="flex flex-col gap-0.5 border-l-2 border-border pl-3">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-medium">{a.label}</span>
                          <StatusChip tone={a.status === "approved" ? "success" : a.status === "sent_back" ? "warning" : a.status === "pending" ? "info" : "neutral"} icon={STEP_ICON[a.status]}>
                            {APPROVAL_STATUS_LABEL[a.status]}
                          </StatusChip>
                          {open.approvals.some((x) => x.round !== a.round) && <span className="text-xs text-text-3">round {a.round}</span>}
                        </span>
                        {a.routeNote && a.status === "pending" && <span className="text-small text-text-3">{a.routeNote}</span>}
                        {a.decidedAt && (
                          <span className="text-small text-text-2">
                            {a.decidedByName}, {when(a.decidedAt)}
                            {a.remarks ? `: “${a.remarks}”` : ""}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </DrawerSection>
                  </> },
                {
                  id: "delivery",
                  label: open.kind === "service" ? "Work and documents" : "Goods and documents",
                  count: open.receipts.filter((g) => g.status !== "cancelled").length,
                  hidden: NOT_SENT.includes(open.status),
                  content: <>
              {!NOT_SENT.includes(open.status) && (
                <DrawerSection title="Vendor updates">
                  <VendorUpdates key={open.id} po={open} canAct={canAct} timeZone={timeZone} onNotice={setNotice} />
                </DrawerSection>
              )}
              {open.kind === "service" && !NOT_SENT.includes(open.status) && (
                <DrawerSection title="Service">
                  <ServiceSection key={open.id} po={open} canAct={receiptAccess.canRecord} timeZone={timeZone} onNotice={setNotice} />
                </DrawerSection>
              )}
              {open.kind === "goods" && !NOT_SENT.includes(open.status) && (
                <DrawerSection title="Goods received">
                  <ReceiptsSection
                    key={open.id}
                    po={open}
                    documents={extras.documents}
                    access={receiptAccess}
                    inventory={inventory}
                    sparesOn={sparesOn}
                    today={today}
                    timeZone={timeZone}
                    onNotice={setNotice}
                  />
                </DrawerSection>
              )}
              {open.kind === "goods" && open.issueLines.some((l) => l.stocked > 0 || l.awaitingInventory > 0) && (
                <DrawerSection title="Issued to the requester">
                  <IssueSection
                    key={`${open.id}-${open.issues.length}`}
                    po={open}
                    canIssue={receiptAccess.canRecord}
                    timeZone={timeZone}
                    onNotice={setNotice}
                  />
                </DrawerSection>
              )}
              {extras.documents.length > 0 && (
                <DrawerSection title="Documents to receive">
                  <DocumentsSection
                    key={open.id}
                    documents={extras.documents}
                    canConfirm={receiptAccess.canRecord}
                    isPm={isPm}
                    open={open.requisitionStatus === "ordered" && open.status !== "cancelled"}
                    timeZone={timeZone}
                    onNotice={setNotice}
                  />
                </DrawerSection>
              )}
                  </>,
                },
                { id: "vendor", label: "Vendor and files", content: <>
              {(open.requisitionStatus === "completed" || extras.evaluation) && open.status !== "cancelled" && (
                <DrawerSection title="Vendor evaluation">
                  <EvaluationSection
                    key={open.id}
                    po={open}
                    evaluation={extras.evaluation}
                    documents={extras.documents}
                    previous={extras.previous}
                    canEvaluate={canAct && open.requesterId !== me}
                    isPm={isPm}
                    timeZone={timeZone}
                    onNotice={setNotice}
                  />
                </DrawerSection>
              )}
              <DrawerSection title="Files">
                <ProcurementFilesPanel table="purchase_orders" recordId={open.id} files={open.files} kinds={["acknowledgement", "other"]} canAdd={canAct} />
              </DrawerSection>
                  </> },
                { id: "terms", label: "Terms", content: <>
              <DrawerSection title="Delivery and payment">
                <PoTerms key={open.id} po={open} schedule={extras.schedule} canChange={isPm && open.status === "draft"} choices={termChoices} onNotice={setNotice} />
              </DrawerSection>
              <DrawerSection title="Terms and conditions">
                <p className="text-small whitespace-pre-line text-text-2">{open.terms ?? "None set. Add them under Procurement → PO terms, or here with “Change” while it is a draft."}</p>
                {open.notes && <p className="text-small whitespace-pre-line text-text-2">Notes: {open.notes}</p>}
              </DrawerSection>
                  </> },
              ]}
            />
          </>
        )}
      </DetailDrawer>

      {open && dialog === "change" && (
        <ChangeDialog po={open} pending={busy} onClose={() => setDialog(null)} onSave={(v) => start(async () => finish(await updatePurchaseOrder({ id: open.id, ...v })))} />
      )}
      {open && dialog === "issue" && (
        <SimpleDialog
          title={`Send ${open.code} to the vendor`}
          description="Accounts has approved it. The app can't email yet: download the PDF and email it to the vendor (copies to the Director and Head of Accounts), then record it here. The requester and the PO copy recipients are told."
          fields={[{ key: "to", label: "Sent to", initial: open.vendor.email ?? "", required: true, placeholder: "The vendor's email" }]}
          button="Mark as sent"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await issuePurchaseOrder(open.id, v.to)))}
          extra={
            <Button variant="secondary" asChild>
              <a href={`/print/purchase-orders/${open.id}/pdf`}>
                <Download aria-hidden /> Download the PDF
              </a>
            </Button>
          }
        />
      )}
      {open && dialog === "cancel" && (
        <SimpleDialog
          title={`Cancel ${open.code}?`}
          description="Only before anything is received. The requisition goes back to approved, so a new purchase order can be generated."
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Cancel the purchase order"
          destructive
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await cancelPurchaseOrder(open.id, v.why)))}
        />
      )}
      {open && open.myApprovalId && (dialog === "approve" || dialog === "send_back") && (
        <SimpleDialog
          title={dialog === "approve" ? `Approve ${open.code}` : `Send ${open.code} back`}
          description={
            dialog === "approve"
              ? "It can then go to the vendor."
              : "It goes back to the Procurement Manager as a draft, to change and send to you again."
          }
          fields={[
            dialog === "approve"
              ? { key: "remarks", label: "Remarks (optional)", initial: "", multiline: true }
              : { key: "remarks", label: "What should change?", initial: "", required: true, multiline: true },
          ]}
          button={dialog === "approve" ? "Approve" : "Send back"}
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await decidePurchaseOrder(open.myApprovalId!, dialog, v.remarks)))}
        />
      )}
    </>
  );
}

export function ChangeDialog({
  po,
  pending,
  onClose,
  onSave,
}: {
  po: PoDetail;
  pending: boolean;
  onClose: () => void;
  onSave: (v: { deliverBy: string; address: string; terms: string; notes: string }) => void;
}) {
  const [deliverBy, setDeliverBy] = useState(po.deliverBy ? formatDate(po.deliverBy) : "");
  const [address, setAddress] = useState(po.deliveryAddress ?? "");
  const [terms, setTerms] = useState(po.terms ?? "");
  const [notes, setNotes] = useState(po.notes ?? "");
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">Change {po.code}</DialogTitle>
          <DialogDescription>Items and prices come from the selected quotation and don&apos;t change here.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <DateField label="Deliver by" name="po-by" optional value={deliverBy} onChange={setDeliverBy} className="sm:max-w-48" />
          <Area id="po-address" label="Deliver to" value={address} onChange={setAddress} max={500} rows={2} />
          <Area id="po-terms" label="Terms and conditions" value={terms} onChange={setTerms} max={5000} rows={6} />
          <Area id="po-notes" label="Notes" value={notes} onChange={setNotes} max={2000} rows={2} />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" loading={pending} onClick={() => onSave({ deliverBy, address, terms, notes })}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Area({ id, label, value, onChange, max, rows }: { id: string; label: string; value: string; onChange: (v: string) => void; max: number; rows: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label} <span className="text-xs font-normal text-text-3">(optional)</span>
      </label>
      <textarea id={id} rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "h-auto py-2")} />
    </div>
  );
}
