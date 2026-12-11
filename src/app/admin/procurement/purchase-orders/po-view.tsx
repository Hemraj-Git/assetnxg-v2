"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeCheck, CircleCheck, CircleX, FileText, Hourglass, Mail, PackageCheck, Send, Truck, type LucideIcon } from "lucide-react";
import { replaceQuery } from "@/lib/use-url-query";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateField } from "@/components/ui/date-field";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { PO_STATUS_LABEL, PO_STATUS_TONE, type PoStatus } from "@/lib/procurement";
import type { PoDetail, PoRow } from "@/lib/purchase-orders-server";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { KindChip } from "../requisition-chip";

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

type Notice = { error: string | null; success: string | null };

/** The purchase orders (owner, 10-12-2026): each row opens its purchase file. */
export function PoView({
  rows,
  total,
  params,
  view,
  counts,
  currency,
  inBrowser = false,
}: {
  rows: PoRow[];
  total: number;
  params: TableParams;
  view: "open" | "all";
  counts: { open: number; all: number };
  currency: string;
  /** Every order is in the browser (TanStack Query). */
  inBrowser?: boolean;
}) {
  const router = useRouter();
  const [notice] = useState<Notice>({ error: null, success: null });
  const [, start] = useTransition();

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (inBrowser) return replaceQuery(next);
    const qs = next.toString();
    start(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  };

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
        inBrowser={inBrowser}
        openRowId={null}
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
