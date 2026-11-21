"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleCheck, CircleX, Clock, Lock, Package, PackageCheck, Truck, type LucideIcon } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DetailDrawer, DrawerBody, DrawerFacts, DrawerHeader, DrawerSection } from "@/components/ui/detail-drawer";
import { FormMessage, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { MATERIAL_STATUS_LABEL, MATERIAL_STATUS_TONE, REQUISITION_STATUS_LABEL, canGiveNow, isOpenMaterialRequest, type MaterialStatus } from "@/lib/procurement";
import { closeMaterialRequest, issueMaterialRequest } from "@/lib/store-actions";
import type { MaterialRequestDetail, MaterialRequestRow } from "@/lib/store-server";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { SimpleDialog } from "../purchase-orders/po-view";

export type StoreTab = "open" | "closed" | "all";
const TAB_LABEL: Record<StoreTab, string> = { open: "Waiting for the store", closed: "Closed", all: "All" };

const MR_ICON: Record<MaterialStatus, LucideIcon> = { open: Clock, part_issued: Truck, closed: CircleCheck, cancelled: CircleX };

export function MaterialChip({ status }: { status: MaterialStatus }) {
  return (
    <StatusChip tone={MATERIAL_STATUS_TONE[status]} icon={MR_ICON[status]}>
      {MATERIAL_STATUS_LABEL[status]}
    </StatusChip>
  );
}

type Notice = { error: string | null; success: string | null };

export function StoreView({
  rows,
  total,
  params,
  view,
  counts,
  open,
  timeZone,
  isStore,
  sparesLink,
}: {
  rows: MaterialRequestRow[];
  total: number;
  params: TableParams;
  view: StoreTab;
  counts: Record<StoreTab, number>;
  open: MaterialRequestDetail | null;
  timeZone: string;
  /** The Store In-charge, or the Procurement Executive or Manager: gives and closes. */
  isStore: boolean;
  /** Admins: the Spares page is theirs. */
  sparesLink: boolean;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [dialog, setDialog] = useState<"give" | "close" | null>(null);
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

  const columns: ColumnDef<MaterialRequestRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "department",
      header: "Asked by",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{row.original.departmentName}</span>
          <span className="truncate text-small text-text-3">{row.original.requesterName}</span>
        </span>
      ),
    },
    { id: "purpose", header: "For", meta: { priority: 2 }, cell: ({ row }) => <span className="line-clamp-2">{row.original.purpose}</span> },
    {
      id: "items",
      header: "Items",
      meta: { priority: 1, align: "end" },
      cell: ({ row }) => (
        <span className="flex flex-col items-end tabular-nums">
          {row.original.lineCount}
          {isOpenMaterialRequest(row.original.status) && row.original.outstanding > 0 && <span className="text-xs text-text-3">{row.original.outstanding} to give</span>}
        </span>
      ),
    },
    {
      id: "needed",
      header: "Needed by",
      meta: { priority: 3 },
      cell: ({ row }) => <span className="tabular-nums text-text-2">{row.original.neededBy ? formatDate(row.original.neededBy) : "—"}</span>,
    },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <MaterialChip status={row.original.status} /> },
  ];

  return (
    <>
      {(notice.error || notice.success) && <FormMessage tone={notice.error ? "error" : "success"}>{notice.error ?? notice.success}</FormMessage>}

      <nav aria-label="Store request views" className="flex gap-1 overflow-x-auto border-b border-border">
        {(["open", "closed", "all"] as const).map((v) => (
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
            {TAB_LABEL[v]}
            <span className="rounded-xs bg-sunken px-1.5 text-xs leading-[18px] text-text-2 tabular-nums">{formatCount(counts[v])}</span>
          </button>
        ))}
      </nav>

      <DataTable
        id="store-requests"
        noun={{ one: "store request", many: "store requests" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={{ sortable: ["code", "department", "needed", "status"], sort: "code", dir: "desc" }}
        searchPlaceholder="Search number, department, person or purpose"
        openRowId={open?.id ?? null}
        onOpenRow={(r) => go({ open: open?.id === r.id ? null : r.id })}
        empty={<TableMessage icon={Package}>{view === "open" ? "Nothing is waiting for the store." : "No store requests here."}</TableMessage>}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <span className="justify-self-end">
              <MaterialChip status={r.status} />
            </span>
            <span className="col-span-2 text-sm font-medium">
              {r.departmentName} · {r.requesterName}
            </span>
            <span className="col-span-2 line-clamp-2 text-small text-text-2">{r.purpose}</span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go({ open: null })} width={640}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.purpose}
              chips={<MaterialChip status={open.status} />}
              actions={
                isStore && isOpenMaterialRequest(open.status) ? (
                  <>
                    <Button onClick={() => setDialog("give")} disabled={!open.lines.some((l) => canGiveNow(l.quantity, l.issued, l.inStock) > 0)}>
                      <PackageCheck aria-hidden /> Give items
                    </Button>
                    <Button variant="secondary" onClick={() => setDialog("close")}>
                      <Lock aria-hidden /> Close
                    </Button>
                  </>
                ) : undefined
              }
            />
            <DrawerBody>
              <DrawerSection title="Request">
                <DrawerFacts
                  items={[
                    { label: "Asked by", value: `${open.departmentName} · ${open.requesterName}` },
                    { label: "Asked on", value: when(open.createdAt) },
                    { label: "Needed by", value: open.neededBy ? formatDate(open.neededBy) : "—" },
                    ...(open.closedAt
                      ? [{ label: open.status === "cancelled" ? "Withdrawn" : "Closed", value: `${when(open.closedAt)}${open.closedByName ? ` by ${open.closedByName}` : ""}${open.closedNote ? ` · ${open.closedNote}` : ""}` }]
                      : []),
                    ...(open.requisition
                      ? [{ label: "Purchase request", value: `${open.requisition.code} · ${REQUISITION_STATUS_LABEL[open.requisition.status]} (for what the store didn't have)` }]
                      : []),
                  ]}
                />
              </DrawerSection>
              <DrawerSection title={`Items (${open.lines.length})`}>
                <table className="w-full text-cell">
                  <thead className="text-left text-xs text-text-3">
                    <tr>
                      <th className="pb-1 font-normal">Item</th>
                      <th className="pb-1 text-right font-normal">Asked</th>
                      <th className="pb-1 text-right font-normal">Given</th>
                      <th className="pb-1 text-right font-normal">In stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {open.lines.map((l) => {
                      const short = isOpenMaterialRequest(open.status) && l.quantity - l.issued > l.inStock;
                      return (
                        <tr key={l.id} className="border-t border-border align-top">
                          <td className="py-1.5 pr-2">
                            {l.spareName}
                            <span className="id block text-xs text-text-3">{l.spareCode}</span>
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{l.quantity}</td>
                          <td className="py-1.5 text-right tabular-nums">{l.issued}</td>
                          <td className={cn("py-1.5 text-right tabular-nums", short && "font-medium text-warning-ink")}>{l.inStock}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {isOpenMaterialRequest(open.status) && open.lines.some((l) => l.quantity - l.issued > l.inStock) && (
                  <p className="text-small text-text-2">
                    Not enough in stock for everything. Give what there is, then close it saying what is missing; the requester can raise a purchase request for the rest from their phone.
                  </p>
                )}
                {sparesLink && (
                  <p className="text-small text-text-3">
                    Stock levels and history are on <Link href="/admin/spares">Spares &amp; inventory</Link>.
                  </p>
                )}
              </DrawerSection>
            </DrawerBody>
          </>
        )}
      </DetailDrawer>

      {open && dialog === "give" && (
        <GiveDialog request={open} pending={busy} onClose={() => setDialog(null)} onGive={(lines) => start(async () => finish(await issueMaterialRequest(open.id, lines)))} />
      )}
      {open && dialog === "close" && (
        <SimpleDialog
          title={`Close ${open.code}?`}
          description={
            open.outstanding > 0
              ? `${open.outstanding} still to give won't be given. The requester is told why, and can raise a purchase request for it.`
              : "Everything has been given."
          }
          fields={[{ key: "note", label: "Why isn't the rest given?", initial: "", required: true, multiline: true }]}
          button="Close the request"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => start(async () => finish(await closeMaterialRequest(open.id, v.note)))}
        />
      )}
    </>
  );
}

function GiveDialog({
  request,
  pending,
  onClose,
  onGive,
}: {
  request: MaterialRequestDetail;
  pending: boolean;
  onClose: () => void;
  onGive: (lines: { itemId: string; quantity: string }[]) => void;
}) {
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(request.lines.map((l) => [l.id, String(canGiveNow(l.quantity, l.issued, l.inStock))])),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">Give items for {request.code}</DialogTitle>
          <DialogDescription>Filled in with what is left to give, up to what is in stock. Change any number to what you are handing over now.</DialogDescription>
        </DialogHeader>
        <table className="w-full text-cell">
          <thead className="text-left text-xs text-text-3">
            <tr>
              <th className="pb-1 font-normal">Item</th>
              <th className="pb-1 text-right font-normal">Left to give</th>
              <th className="pb-1 text-right font-normal">In stock</th>
              <th className="pb-1 text-right font-normal">Giving now</th>
            </tr>
          </thead>
          <tbody>
            {request.lines
              .filter((l) => l.quantity > l.issued)
              .map((l) => (
                <tr key={l.id} className="border-t border-border align-middle">
                  <td className="py-1.5 pr-2">{l.spareName}</td>
                  <td className="py-1.5 text-right tabular-nums">{l.quantity - l.issued}</td>
                  <td className="py-1.5 text-right tabular-nums">{l.inStock}</td>
                  <td className="py-1.5 text-right">
                    <input
                      aria-label={`Giving now: ${l.spareName}`}
                      inputMode="numeric"
                      value={qty[l.id] ?? ""}
                      onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                      className={cn(inputClass, "ml-auto h-8 w-20 text-right tabular-nums")}
                    />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="button" loading={pending} onClick={() => onGive(request.lines.filter((l) => l.quantity > l.issued).map((l) => ({ itemId: l.id, quantity: qty[l.id] ?? "0" })))}>
            <PackageCheck aria-hidden /> Give
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
