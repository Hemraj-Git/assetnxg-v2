"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleCheck, Clock, Eye, PackageCheck, Pencil, Send, Truck, TriangleAlert, Wrench, XCircle } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import {
  DetailDrawer,
  DrawerBody,
  DrawerFacts,
  DrawerFooter,
  DrawerHeader,
  DrawerSection,
} from "@/components/ui/detail-drawer";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FormMessage } from "@/components/ui/field";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { currencySymbol, formatAmount } from "@/lib/money";
import {
  OUTCOME_LABEL,
  REPAIR_STATE_LABEL,
  SCOPE_LABEL,
  SENT_BY_LABEL,
  repairState,
  repairTimeText,
  repairWhat,
  type RepairState,
} from "@/lib/outside-repairs";
import { formatCount, type TableParams } from "@/lib/table-params";
import { displayCode } from "@/lib/work-orders";
import { cn } from "cn";
import type { RepairRow, SendableJob, Vendor } from "./data";
import { EditRepairDialog, ReturnDialog, SendRepairDialog } from "./repair-dialogs";
import { REPAIRS_TABLE, REPAIR_VIEWS, REPAIR_VIEW_LABEL, type RepairView } from "./repairs-table";

const STATE_LOOK: Record<RepairState, { tone: ChipTone; icon: typeof Clock }> = {
  out: { tone: "info", icon: Truck },
  overdue: { tone: "danger", icon: TriangleAlert },
  returned: { tone: "success", icon: CircleCheck },
};

export function RepairStateChip({ repair, today }: { repair: RepairRow; today: string }) {
  const state = repairState(repair, today);
  return (
    <StatusChip tone={STATE_LOOK[state].tone} icon={STATE_LOOK[state].icon}>
      {REPAIR_STATE_LABEL[state]}
    </StatusChip>
  );
}

const money = (v: number | null) => (v !== null ? `${currencySymbol()} ${formatAmount(v)}` : "—");

type Dialog = { mode: "send" } | { mode: "return" | "edit"; repair: RepairRow };

export function RepairsView({
  rows,
  total,
  params,
  view,
  counts,
  spent,
  jobs,
  vendors,
  today,
  openId: initialOpen,
  create = false,
}: {
  rows: RepairRow[];
  total: number;
  params: TableParams;
  view: RepairView;
  counts: Record<RepairView, number>;
  spent: number;
  jobs: SendableJob[];
  vendors: Vendor[];
  today: string;
  openId: string | null;
  /** ?create=1 (header Create menu): open the create dialog. */
  create?: boolean;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [dialog, setDialog] = useState<Dialog | null>(create && jobs.length > 0 ? { mode: "send" } : null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [, startTransition] = useTransition();
  const index = rows.findIndex((r) => r.id === openId);
  const open = index >= 0 ? rows[index] : null;
  const done = (message: string) => {
    setDialog(null);
    setNotice({ error: null, success: message });
  };
  function setView(v: RepairView) {
    const next = new URLSearchParams(window.location.search);
    if (v === "out") next.delete("view");
    else next.set("view", v);
    next.delete("page");
    next.delete("open");
    const qs = next.toString();
    startTransition(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  }

  const columns: ColumnDef<RepairRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "what",
      header: "What",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[260px] truncate font-medium">{repairWhat(row.original)}</span>
          <span className="max-w-[260px] truncate text-small text-text-3">
            {row.original.scope === "component" && row.original.assetCode
              ? `Part of ${row.original.assetCode} ${row.original.assetName ?? ""}`
              : row.original.assetCode
                ? `${row.original.assetCode} · whole asset`
                : SCOPE_LABEL[row.original.scope]}
          </span>
        </span>
      ),
    },
    { id: "vendor", header: "Vendor", meta: { priority: 1 }, cell: ({ row }) => <span className="block max-w-[180px] truncate">{row.original.vendorName}</span> },
    { id: "sent", header: "Sent", meta: { priority: 1 }, cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.sentOn)}</span> },
    {
      id: "back",
      header: "Back",
      meta: { priority: 0 },
      cell: ({ row }) => {
        const r = row.original;
        const late = repairState(r, today) === "overdue";
        return (
          <span className="flex flex-col tabular-nums">
            <span>{formatDate(r.returnedOn ?? r.expectedBackOn)}</span>
            <span className={cn("text-small", late ? "font-medium text-danger-ink" : "text-text-3")}>{repairTimeText(r, today)}</span>
          </span>
        );
      },
    },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <RepairStateChip repair={row.original} today={today} /> },
    {
      id: "job",
      header: "Job",
      meta: { priority: 2 },
      cell: ({ row }) => <span className="id text-text-2">{displayCode(row.original.jobCode)}</span>,
    },
  ];

  const kpis: { label: string; value: string; tone?: string; view?: RepairView; note?: string }[] = [
    { label: "Out now", value: formatCount(counts.out), view: "out" },
    { label: "Overdue", value: formatCount(counts.overdue), tone: counts.overdue ? "text-danger-ink" : undefined, view: "overdue" },
    { label: "Back", value: formatCount(counts.returned), view: "returned" },
    { label: `Spent (${currencySymbol()})`, value: formatAmount(spent), note: `on repairs back in ${today.slice(0, 4)}` },
  ];

  const sendButton =
    jobs.length > 0 ? (
      <Button onClick={() => setDialog({ mode: "send" })}>
        <Send aria-hidden /> Send for repair
      </Button>
    ) : undefined;

  return (
    <>
      {(notice.error || notice.success) && <FormMessage tone={notice.error ? "error" : "success"}>{notice.error ?? notice.success}</FormMessage>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            disabled={!k.view}
            onClick={() => k.view && setView(k.view)}
            className={cn(
              "flex flex-col gap-1 rounded-md border bg-surface px-4 py-3 text-left enabled:hover:border-border-strong",
              k.view && view === k.view ? "border-primary" : "border-border",
            )}
          >
            <span className="text-xs font-medium text-text-3 uppercase">{k.label}</span>
            <span className={cn("text-[20px] leading-7 font-semibold tabular-nums", k.tone)}>{k.value}</span>
            {k.note && <span className="text-small text-text-3">{k.note}</span>}
          </button>
        ))}
      </div>

      <nav aria-label="Outside repairs" className="flex gap-1 overflow-x-auto border-b border-border">
        {REPAIR_VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => setView(v)}
            className={cn(
              "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
              view === v ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
            )}
          >
            {REPAIR_VIEW_LABEL[v]}
            <span className="text-xs text-text-3 tabular-nums">{formatCount(counts[v])}</span>
          </button>
        ))}
      </nav>

      <DataTable
        id="outside-repairs"
        noun={{ one: "repair", many: "repairs" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={REPAIRS_TABLE}
        searchPlaceholder="Search number, part, asset, vendor, job or gate pass"
        openRowId={openId}
        onOpenRow={(r) => setOpenId((cur) => (cur === r.id ? null : r.id))}
        empty={
          counts.all === 0 ? (
            <TableMessage icon={Truck} actions={sendButton}>
              {jobs.length > 0
                ? "Nothing sent out yet. Send a part or an asset from its job, here or from the job's details."
                : "Nothing sent out yet. Things are sent from an open preventive or corrective job."}
            </TableMessage>
          ) : undefined
        }
        toolbar={sendButton}
        rowMenu={(r) => (
          <>
            <DropdownMenuItem onSelect={() => setOpenId(r.id)}>
              <Eye aria-hidden /> Open details
            </DropdownMenuItem>
            {r.status === "out" && (
              <>
                <DropdownMenuItem onSelect={() => setDialog({ mode: "return", repair: r })}>
                  <PackageCheck aria-hidden /> Record return
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog({ mode: "edit", repair: r })}>
                  <Pencil aria-hidden /> Edit
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <RepairStateChip repair={r} today={today} />
            <span className="col-span-2 truncate text-sm font-medium">{repairWhat(r)}</span>
            <span className="col-span-2 text-small text-text-2">
              {r.vendorName} · {repairTimeText(r, today)}
            </span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)} width={640}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={repairWhat(open)}
              chips={
                <>
                  <RepairStateChip repair={open} today={today} />
                  {open.outcome && (
                    <StatusChip tone={open.outcome === "not_repairable" ? "danger" : "success"} icon={open.outcome === "not_repairable" ? XCircle : Wrench}>
                      {OUTCOME_LABEL[open.outcome]}
                    </StatusChip>
                  )}
                </>
              }
              actions={
                open.status === "out" ? (
                  <>
                    <Button onClick={() => setDialog({ mode: "return", repair: open })}>
                      <PackageCheck aria-hidden /> Record return
                    </Button>
                    <Button variant="ghost" onClick={() => setDialog({ mode: "edit", repair: open })}>
                      <Pencil aria-hidden /> Edit
                    </Button>
                  </>
                ) : undefined
              }
            />
            <DrawerBody>
              <RepairFacts repair={open} today={today} showJob />
            </DrawerBody>
            <DrawerFooter
              position={`${index + 1} of ${rows.length} on this page`}
              onPrevious={index > 0 ? () => setOpenId(rows[index - 1].id) : undefined}
              onNext={index < rows.length - 1 ? () => setOpenId(rows[index + 1].id) : undefined}
            />
          </>
        )}
      </DetailDrawer>

      {dialog?.mode === "send" && <SendRepairDialog job={null} jobs={jobs} vendors={vendors} today={today} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "return" && <ReturnDialog key={dialog.repair.id} repair={dialog.repair} today={today} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "edit" && <EditRepairDialog key={dialog.repair.id} repair={dialog.repair} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}

/** Sent and Return sections; shared with the job's details. */
export function RepairFacts({ repair: r, today, showJob }: { repair: RepairRow; today: string; showJob?: boolean }) {
  return (
    <>
      <DrawerSection title="Sent">
        <DrawerFacts
          items={[
            { label: "What", value: `${repairWhat(r)} · ${SCOPE_LABEL[r.scope].toLowerCase()}` },
            ...(r.assetCode ? [{ label: "Asset", value: <Link href={`/admin/assets/${r.assetCode}`}>{r.assetCode} · {r.assetName}</Link> }] : []),
            ...(showJob ? [{ label: "Job", value: <Link href={`/admin/work-orders?open=${r.jobId}&view=all`}>{displayCode(r.jobCode)}{r.jobTitle ? ` · ${r.jobTitle}` : ""}</Link> }] : []),
            { label: "Fault", value: r.fault ?? "—" },
            { label: "Vendor", value: r.vendorName },
            { label: "How it went", value: SENT_BY_LABEL[r.sentBy] },
            { label: "Sent on", value: formatDate(r.sentOn) },
            { label: "Expected back", value: `${formatDate(r.expectedBackOn)}${r.status === "out" ? ` · ${repairTimeText(r, today)}` : ""}` },
            { label: "Gate pass / challan no.", value: r.dispatchRef ?? "—" },
            { label: "Vendor's job no.", value: r.vendorRef ?? "—" },
            { label: "Estimated cost", value: money(r.estimatedCost) },
            { label: "Recorded by", value: r.recordedByName ?? "—" },
            ...(r.hasDispatchPhoto ? [{ label: "Photo", value: "Taken when sent" }] : []),
          ]}
        />
      </DrawerSection>
      {r.status === "returned" && (
        <DrawerSection title="Return">
          <DrawerFacts
            items={[
              { label: "Came back on", value: `${formatDate(r.returnedOn)} · ${repairTimeText(r, today)}` },
              { label: "Outcome", value: r.outcome ? OUTCOME_LABEL[r.outcome] : "—" },
              { label: "Actual cost", value: money(r.actualCost) },
              { label: "Remarks", value: r.returnRemarks ?? "—" },
              { label: "Recorded by", value: r.returnedByName ?? "—" },
              ...(r.hasReturnPhoto ? [{ label: "Photo", value: "Taken on return" }] : []),
            ]}
          />
        </DrawerSection>
      )}
    </>
  );
}
