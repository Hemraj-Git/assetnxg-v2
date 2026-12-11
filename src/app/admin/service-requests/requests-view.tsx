"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCircle2, CircleDot, Clock, Eye, Inbox, Plus, Settings2, Wrench, XCircle } from "lucide-react";
import { replaceQuery } from "@/lib/use-url-query";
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
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { PRIORITY_LABEL } from "@/lib/categories";
import { formatDate, formatTime } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { ROLE_LABELS } from "@/lib/roles";
import {
  REQUEST_KIND_LABEL,
  REQUEST_STATUS_LABEL,
  isActive,
  slaBreached,
  slaText,
  type RequestKind,
  type RequestStatus,
  type SlaHours,
} from "@/lib/service-requests";
import { formatCount, type TableParams } from "@/lib/table-params";
import { PENDING_ASSIGNMENT, WORK_STATUS_LABEL } from "@/lib/work-orders";
import { cn } from "cn";
import { PhotoStrip } from "@/components/ui/photo-strip";
import { PriorityChip } from "../work-orders/work-chips";
import type { Assignee } from "../work-orders/data";
import type { RequestRefs, RequestRow } from "./data";
import { DismissDialog, MakeJobDialog, RaiseRequestDialog, SlaDialog } from "./request-dialogs";
import { REQUESTS_TABLE, REQUEST_VIEWS, REQUEST_VIEW_LABEL, type RequestView } from "./requests-table";

const STATUS_LOOK: Record<RequestStatus, { tone: ChipTone; icon: typeof Clock }> = {
  open: { tone: "info", icon: Inbox },
  in_progress: { tone: "warning", icon: CircleDot },
  resolved: { tone: "success", icon: CheckCircle2 },
  closed: { tone: "neutral", icon: XCircle },
};

function RequestStatusChip({ status, className }: { status: RequestStatus; className?: string }) {
  return (
    <StatusChip tone={STATUS_LOOK[status].tone} icon={STATUS_LOOK[status].icon} className={className}>
      {REQUEST_STATUS_LABEL[status]}
    </StatusChip>
  );
}

type Dialog = { mode: "raise" } | { mode: "sla" } | { mode: "job" | "dismiss"; request: RequestRow };

export function RequestsView({
  rows,
  total,
  params,
  view,
  counts,
  kinds,
  refs,
  people,
  sla,
  openId: initialOpen,
  create = false,
  timeZone,
  nowIso,
  inBrowser = false,
}: {
  rows: RequestRow[];
  total: number;
  params: TableParams;
  view: RequestView;
  counts: Record<RequestView, number>;
  kinds: RequestKind[];
  refs: RequestRefs;
  people: Assignee[];
  sla: SlaHours;
  /** ?open= from a notification. */
  openId: string | null;
  /** ?create=1 (header Create menu): open the create dialog. */
  create?: boolean;
  timeZone: string;
  /** The server's "now", so SLA wording matches on both sides. */
  nowIso: string;
  /** Every request is in the browser (TanStack Query): views change the
   *  address without asking the server. */
  inBrowser?: boolean;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [dialog, setDialog] = useState<Dialog | null>(create ? { mode: "raise" } : null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [, startTransition] = useTransition();
  const [now, setNow] = useState(() => new Date(nowIso));
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const index = rows.findIndex((r) => r.id === openId);
  const open = index >= 0 ? rows[index] : null;
  const done = (message: string) => {
    setDialog(null);
    setNotice({ error: null, success: message });
  };

  function setView(v: RequestView) {
    const next = new URLSearchParams(window.location.search);
    if (v === "active") next.delete("view");
    else next.set("view", v);
    next.delete("page");
    next.delete("open");
    if (inBrowser) return replaceQuery(next);
    const qs = next.toString();
    startTransition(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  }

  const canJob = (r: RequestRow) => r.status === "open" && !r.job;
  const canDismiss = (r: RequestRow) => isActive(r.status) && !(r.job && (r.job.status === "scheduled" || r.job.status === "in_progress"));

  const columns: ColumnDef<RequestRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "title",
      header: "Request",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[280px] truncate font-medium">{row.original.title}</span>
          <span className="max-w-[280px] truncate text-small text-text-3">
            {REQUEST_KIND_LABEL[row.original.kind]} · {row.original.requesterName}
            {row.original.requesterRole === "guest" ? " (guest)" : ""}
          </span>
        </span>
      ),
    },
    {
      id: "where",
      header: "Where",
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[200px] truncate">{row.original.place}</span>
          {row.original.assetCode && (
            <span className="max-w-[200px] truncate text-small text-text-3">
              {row.original.assetCode} {row.original.assetName}
            </span>
          )}
        </span>
      ),
    },
    { id: "priority", header: "Priority", meta: { priority: 1 }, cell: ({ row }) => <PriorityChip priority={row.original.priority} /> },
    {
      id: "raised",
      header: "Raised",
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span className="flex flex-col tabular-nums">
          <span>{formatDate(row.original.createdAt, timeZone)}</span>
          <span className="text-small text-text-3">{formatTime(row.original.createdAt, timeZone)}</span>
        </span>
      ),
    },
    {
      id: "due",
      header: "SLA",
      meta: { priority: 0 },
      cell: ({ row }) => {
        const late = slaBreached(row.original.dueAt, row.original.status, now);
        const t = slaText(row.original.dueAt, row.original.status, now);
        return t ? (
          <span className={cn("text-small font-medium tabular-nums", late ? "text-danger-ink" : "text-text-2")}>{t}</span>
        ) : (
          <span className="text-small text-text-3">—</span>
        );
      },
    },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <RequestStatusChip status={row.original.status} /> },
    {
      id: "job",
      header: "Job",
      meta: { priority: 2 },
      cell: ({ row }) =>
        row.original.job ? (
          <span className={row.original.job.code ? "id" : "text-small text-text-3"}>{row.original.job.code ?? PENDING_ASSIGNMENT}</span>
        ) : (
          <span className="text-small text-text-3">—</span>
        ),
    },
  ];

  return (
    <>
      <NoticeToast notice={notice} />

      <nav aria-label="Requests" className="flex gap-1 overflow-x-auto border-b border-border">
        {REQUEST_VIEWS.map((v) => {
          const on = view === v;
          return (
            <button
              key={v}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => setView(v)}
              className={cn(
                "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
                on ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
              )}
            >
              {REQUEST_VIEW_LABEL[v]}
              <span className={cn("text-xs tabular-nums", v === "overdue" && counts.overdue ? "font-semibold text-danger-ink" : "text-text-3")}>
                {formatCount(counts[v])}
              </span>
            </button>
          );
        })}
      </nav>

      <DataTable
        id="service-requests"
        noun={{ one: "request", many: "requests" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={REQUESTS_TABLE}
        searchPlaceholder="Search number, problem, place, requester or job"
        inBrowser={inBrowser}
        openRowId={openId}
        onOpenRow={(r) => setOpenId((cur) => (cur === r.id ? null : r.id))}
        empty={
          counts.all === 0 ? (
            <TableMessage
              icon={Inbox}
              actions={
                <Button onClick={() => setDialog({ mode: "raise" })}>
                  <Plus aria-hidden /> Raise a request
                </Button>
              }
            >
              No requests yet. People raise them from a QR scan or the field app; you can raise one here too.
            </TableMessage>
          ) : undefined
        }
        toolbar={
          <>
            <Button variant="ghost" onClick={() => setDialog({ mode: "sla" })}>
              <Settings2 aria-hidden /> SLA hours
            </Button>
            <Button onClick={() => setDialog({ mode: "raise" })}>
              <Plus aria-hidden /> Raise a request
            </Button>
          </>
        }
        rowMenu={(r) => (
          <>
            <DropdownMenuItem onSelect={() => setOpenId(r.id)}>
              <Eye aria-hidden /> Open details
            </DropdownMenuItem>
            {canJob(r) && (
              <DropdownMenuItem onSelect={() => setDialog({ mode: "job", request: r })}>
                <Wrench aria-hidden /> Create job
              </DropdownMenuItem>
            )}
            {canDismiss(r) && (
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ mode: "dismiss", request: r })}>
                <Ban aria-hidden /> Close without a job…
              </DropdownMenuItem>
            )}
          </>
        )}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <RequestStatusChip status={r.status} className="justify-self-end" />
            <span className="col-span-2 truncate text-sm font-medium">{r.title}</span>
            <span className="col-span-2 text-small text-text-2">
              {r.place} · {PRIORITY_LABEL[r.priority]}
              {slaText(r.dueAt, r.status, now) ? ` · ${slaText(r.dueAt, r.status, now)}` : ""}
            </span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)} width={640}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.title}
              chips={
                <>
                  <RequestStatusChip status={open.status} />
                  <PriorityChip priority={open.priority} />
                </>
              }
              actions={
                <>
                  {canJob(open) && (
                    <Button onClick={() => setDialog({ mode: "job", request: open })}>
                      <Wrench aria-hidden /> Create job
                    </Button>
                  )}
                  {canDismiss(open) && (
                    <Button variant="ghost" onClick={() => setDialog({ mode: "dismiss", request: open })}>
                      <Ban aria-hidden /> Close without a job
                    </Button>
                  )}
                </>
              }
            />
            <DrawerBody>
              <DrawerSection title="What's wrong">
                <p className="text-cell whitespace-pre-line">{open.description}</p>
              </DrawerSection>
              <DrawerSection title="Request">
                <DrawerFacts
                  items={[
                    { label: "Type", value: REQUEST_KIND_LABEL[open.kind] },
                    { label: "Where", value: open.place },
                    {
                      label: "Equipment",
                      value: open.assetCode ? (
                        <Link href={`/admin/assets/${open.assetCode}`}>
                          {open.assetCode} · {open.assetName}
                        </Link>
                      ) : (
                        "—"
                      ),
                    },
                    {
                      label: "Priority",
                      value: `${PRIORITY_LABEL[open.priority]}${open.priorityLocked ? " · set by the equipment" : " · chosen by the requester"}`,
                    },
                    {
                      label: "SLA",
                      value: `${open.slaHours} h · by ${formatDate(open.dueAt, timeZone)} ${formatTime(open.dueAt, timeZone)}${
                        slaText(open.dueAt, open.status, now) ? ` · ${slaText(open.dueAt, open.status, now)}` : ""
                      }`,
                    },
                  ]}
                />
              </DrawerSection>
              {open.photos.length > 0 && (
                <DrawerSection title="Photos">
                  <PhotoStrip photos={open.photos.map((p, i) => [`Photo ${i + 1}`, p] as [string, string])} />
                </DrawerSection>
              )}
              <DrawerSection title="Raised by">
                <DrawerFacts
                  items={[
                    { label: "Name", value: open.requesterName },
                    {
                      label: "Role",
                      value: open.requesterRole ? (ROLE_LABELS[open.requesterRole as keyof typeof ROLE_LABELS] ?? open.requesterRole) : "—",
                    },
                    { label: "Email", value: open.requesterEmail ?? "—" },
                    { label: "Phone", value: open.requesterPhone ?? "—" },
                  ]}
                />
              </DrawerSection>
              <DrawerSection title="Job">
                {open.job ? (
                  <DrawerFacts
                    items={[
                      {
                        label: "Job",
                        value: (
                          <Link href={`/admin/work-orders?open=${open.job.id}&view=all`}>{open.job.code ?? PENDING_ASSIGNMENT}</Link>
                        ),
                      },
                      { label: "Status", value: WORK_STATUS_LABEL[open.job.status] },
                      { label: "Assigned to", value: open.job.assignee ?? "No one yet" },
                    ]}
                  />
                ) : (
                  <p className="text-small text-text-3">{open.status === "closed" ? "Closed without a job." : "No job yet."}</p>
                )}
              </DrawerSection>
              <DrawerSection title="Timeline">
                <ol className="flex flex-col gap-1.5 text-cell">
                  <li>
                    <span className="text-text-3 tabular-nums">
                      {formatDate(open.createdAt, timeZone)} {formatTime(open.createdAt, timeZone)}
                    </span>{" "}
                    Raised by {open.requesterName}
                  </li>
                  {open.resolvedAt && (
                    <li>
                      <span className="text-text-3 tabular-nums">
                        {formatDate(open.resolvedAt, timeZone)} {formatTime(open.resolvedAt, timeZone)}
                      </span>{" "}
                      Resolved: its job was completed
                    </li>
                  )}
                  {open.closedAt && (
                    <li>
                      <span className="text-text-3 tabular-nums">
                        {formatDate(open.closedAt, timeZone)} {formatTime(open.closedAt, timeZone)}
                      </span>{" "}
                      Closed by {open.closedBy ?? "someone"}: {open.closeReason}
                    </li>
                  )}
                </ol>
              </DrawerSection>
            </DrawerBody>
            <DrawerFooter
              position={`${index + 1} of ${rows.length} on this page`}
              onPrevious={index > 0 ? () => setOpenId(rows[index - 1].id) : undefined}
              onNext={index < rows.length - 1 ? () => setOpenId(rows[index + 1].id) : undefined}
            />
          </>
        )}
      </DetailDrawer>

      {dialog?.mode === "raise" && <RaiseRequestDialog kinds={kinds} refs={refs} sla={sla} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "sla" && <SlaDialog sla={sla} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "job" && (
        <MakeJobDialog key={dialog.request.id} request={dialog.request} people={people} timeZone={timeZone} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.mode === "dismiss" && <DismissDialog key={dialog.request.id} request={dialog.request} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}
