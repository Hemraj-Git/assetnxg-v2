"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCheck, Eye, PackageCheck, Pencil, Play, Plus, Send, UserPlus, Wrench } from "lucide-react";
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
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { PRIORITY_LABEL } from "@/lib/categories";
import { formatDate, formatTime } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { canSendFromJob, repairTimeText, repairWhat } from "@/lib/outside-repairs";
import { formatCount, type TableParams } from "@/lib/table-params";
import { REPEAT_LABEL } from "@/lib/templates";
import {
  DONE_BY_LABEL,
  PENDING_ASSIGNMENT,
  WORK_KIND_LABEL,
  WORK_SOURCE_LABEL,
  canStartFrom,
  startWindow,
  displayCode,
  dueText,
  isOpen,
  isOverdue,
  partsText,
  type WorkKind,
} from "@/lib/work-orders";
import { cn } from "cn";
import { evidenceSrc } from "@/lib/evidence";
import { PhotoStrip } from "@/components/ui/photo-strip";
import type { RepairRow, Vendor } from "../outside-repairs/data";
import { ReturnDialog, SendRepairDialog } from "../outside-repairs/repair-dialogs";
import { RepairStateChip } from "../outside-repairs/repairs-view";
import { setCleaningStatus } from "./actions";
import type { Assignee, JobSource, WorkOrderRow, WorkRefs } from "./data";
import { PriorityChip, WorkStatusChip } from "./work-chips";
import { AssignDialog, CancelWorkDialog, CreateWorkDialog, EditWorkDialog, ResolveDialog } from "./work-dialogs";
import { WORK_ORDERS_TABLE, WORK_VIEWS, WORK_VIEW_LABEL, type WorkFilters, type WorkView } from "./work-orders-table";

type Dialog =
  | { mode: "create" }
  | { mode: "assign" | "edit" | "resolve" | "cancel" | "send"; job: WorkOrderRow }
  | { mode: "return"; repair: RepairRow };

const KIND_HREF: Record<WorkKind | "all", string> = {
  all: "/admin/work-orders",
  preventive: "/admin/work-orders/preventive",
  corrective: "/admin/work-orders/corrective",
  housekeeping: "/admin/work-orders/housekeeping",
};

export function WorkOrdersView({
  kind,
  kinds,
  rows,
  total,
  params,
  filters,
  counts,
  refs,
  people,
  today,
  timeZone,
  openId: initialOpen = null,
  create = false,
  repairs = null,
  sources = {},
  inBrowser = false,
}: {
  /** null = the hub (all kinds the modules allow). */
  kind: WorkKind | null;
  kinds: WorkKind[];
  rows: WorkOrderRow[];
  total: number;
  params: TableParams;
  filters: WorkFilters;
  counts: Record<WorkView, number>;
  refs: WorkRefs;
  people: Assignee[];
  today: string;
  timeZone: string;
  /** ?open= from a notification or a request. */
  openId?: string | null;
  /** ?create=1 (header Create menu): open the create dialog. */
  create?: boolean;
  /** Outside repairs module on: what the jobs on this page sent out. */
  repairs?: { byJob: Record<string, RepairRow[]>; vendors: Vendor[] } | null;
  /** The request or inspection each job on this page came from. */
  sources?: Record<string, JobSource>;
  /** Every job is in the browser (TanStack Query): filters change the
   *  address without asking the server. */
  inBrowser?: boolean;
}) {
  const { amount, symbol } = useMoney();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [dialog, setDialog] = useState<Dialog | null>(create ? { mode: "create" } : null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [busy, startTransition] = useTransition();

  const index = rows.findIndex((r) => r.id === openId);
  const open = index >= 0 ? rows[index] : null;

  function setFilter(key: keyof WorkFilters, value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    if (inBrowser) return replaceQuery(next);
    const qs = next.toString();
    startTransition(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  }

  const done = (message: string) => {
    setDialog(null);
    setNotice({ error: null, success: message });
  };
  const run = (task: () => Promise<ActionState>) => startTransition(async () => setNotice(await task()));

  const columns: ColumnDef<WorkOrderRow, unknown>[] = [
    {
      id: "code",
      header: "Number",
      meta: { priority: 0, sticky: true },
      cell: ({ row }) =>
        row.original.code ? <span className="id">{row.original.code}</span> : <span className="text-small text-text-3">{PENDING_ASSIGNMENT}</span>,
    },
    {
      id: "title",
      header: "Job",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[280px] truncate font-medium">{row.original.title}</span>
          <span className="truncate text-small text-text-3">
            {[!kind && WORK_KIND_LABEL[row.original.kind], row.original.repeats && REPEAT_LABEL[row.original.repeats], row.original.source !== "routine" && `from ${WORK_SOURCE_LABEL[row.original.source].toLowerCase()}`]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      ),
    },
    {
      id: "where",
      header: "Asset / place",
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          {row.original.assetCode && (
            <span className="max-w-[220px] truncate">
              <span className="id">{row.original.assetCode}</span> {row.original.assetName}
            </span>
          )}
          <span className="max-w-[220px] truncate text-small text-text-3">{row.original.place || "—"}</span>
        </span>
      ),
    },
    {
      id: "assignee",
      header: "Assigned to",
      meta: { priority: 1 },
      cell: ({ row }) => <span className={cn("block max-w-[160px] truncate", !row.original.assigneeName && "text-text-3")}>{row.original.assigneeName ?? "No one"}</span>,
    },
    {
      id: "due",
      header: "Due",
      meta: { priority: 0 },
      cell: ({ row }) => {
        const late = isOverdue(row.original.dueOn, row.original.status, today);
        const hint = dueText(row.original.dueOn, row.original.status, today);
        return (
          <span className="flex flex-col tabular-nums">
            <span>{formatDate(row.original.dueOn)}</span>
            {hint && <span className={cn("text-small", late ? "font-medium text-danger-ink" : "text-text-3")}>{hint}</span>}
          </span>
        );
      },
    },
    {
      // Owner, 09-12-2026: when the window opens, in the list (not only the drawer).
      id: "start",
      header: "Can start from",
      meta: { priority: 2 },
      cell: ({ row }) => {
        const w = startWindow(row.original.dueOn, row.original.repeats, row.original.status, today);
        if (!w) return <span className="text-small text-text-3">—</span>;
        return (
          <span className="flex flex-col tabular-nums">
            <span>{formatDate(w.from)}</span>
            {w.note && <span className={cn("text-small", w.open ? "font-medium text-success-ink" : "text-text-3")}>{w.note}</span>}
          </span>
        );
      },
    },
    { id: "priority", header: "Priority", meta: { priority: 2 }, cell: ({ row }) => <PriorityChip priority={row.original.priority} /> },
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <WorkStatusChip status={row.original.status} /> },
  ];

  const kpis: { view: WorkView; label: string; tone?: string }[] = [
    { view: "open", label: "Open" },
    { view: "overdue", label: "Overdue", tone: counts.overdue ? "text-danger-ink" : undefined },
    { view: "unassigned", label: "Pending assignment", tone: counts.unassigned ? "text-warning-ink" : undefined },
    { view: "completed", label: "Completed" },
  ];

  return (
    <>
      <NoticeToast notice={notice} />

      {kinds.length > 1 && (
        <nav aria-label="Type of work" className="flex gap-1 overflow-x-auto border-b border-border">
          {(["all", ...kinds] as const).map((k) => {
            const on = (kind ?? "all") === k;
            return (
              <Link
                key={k}
                href={KIND_HREF[k]}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "-mb-px flex-none border-b-2 px-3 py-2 text-[13.5px] font-medium no-underline",
                  on ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
                )}
              >
                {k === "all" ? "All" : WORK_KIND_LABEL[k]}
              </Link>
            );
          })}
        </nav>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.view}
            type="button"
            onClick={() => setFilter("view", k.view === "open" ? "" : k.view)}
            aria-pressed={filters.view === k.view}
            className={cn(
              "flex flex-col gap-1 rounded-md border bg-surface px-4 py-3 text-left hover:border-border-strong",
              filters.view === k.view ? "border-primary" : "border-border",
            )}
          >
            <span className="text-xs font-medium text-text-3 uppercase">{k.label}</span>
            <span className={cn("text-[20px] leading-7 font-semibold tabular-nums", k.tone)}>{formatCount(counts[k.view])}</span>
          </button>
        ))}
      </div>

      <nav aria-label="Status" className="flex gap-1 overflow-x-auto border-b border-border">
        {WORK_VIEWS.map((v) => {
          const on = filters.view === v;
          return (
            <button
              key={v}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => setFilter("view", v === "open" ? "" : v)}
              className={cn(
                "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
                on ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
              )}
            >
              {WORK_VIEW_LABEL[v]}
              <span className="text-xs text-text-3 tabular-nums">{formatCount(counts[v])}</span>
            </button>
          );
        })}
      </nav>

      <DataTable
        id={`work-orders-${kind ?? "all"}`}
        noun={{ one: "job", many: "jobs" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={WORK_ORDERS_TABLE}
        searchPlaceholder="Search number, job, asset, place or person"
        inBrowser={inBrowser}
        openRowId={openId}
        onOpenRow={(r) => setOpenId((cur) => (cur === r.id ? null : r.id))}
        empty={
          counts.all === 0 ? (
            <TableMessage
              icon={Wrench}
              actions={
                <Button onClick={() => setDialog({ mode: "create" })}>
                  <Plus aria-hidden /> Create work order
                </Button>
              }
            >
              No jobs yet. Create one here; scheduled PM, service requests and inspections will add theirs as they arrive.
            </TableMessage>
          ) : undefined
        }
        toolbar={
          <>
            <label className="sr-only" htmlFor="wo-assignee">
              Assigned to
            </label>
            <select
              id="wo-assignee"
              value={filters.assignee ?? ""}
              onChange={(e) => setFilter("assignee", e.target.value)}
              className={cn(inputClass, "h-8 w-auto max-w-48 cursor-pointer pr-8 text-[13px]", filters.assignee && "border-primary")}
            >
              <option value="">Anyone</option>
              <option value="none">No one yet</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button onClick={() => setDialog({ mode: "create" })}>
              <Plus aria-hidden /> Create work order
            </Button>
          </>
        }
        rowMenu={(r) => <RowActions job={r} onOpen={() => setOpenId(r.id)} setDialog={setDialog} run={run} busy={busy} repairsOn={Boolean(repairs)} />}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className={cn("text-small", r.code ? "id text-text-3" : "text-text-3")}>{displayCode(r.code)}</span>
            <WorkStatusChip status={r.status} className="justify-self-end" />
            <span className="col-span-2 truncate text-sm font-medium">{r.title}</span>
            <span className="col-span-2 text-small text-text-2">
              {[r.assetCode, r.place].filter(Boolean).join(" · ")} · {formatDate(r.dueOn)} · {r.assigneeName ?? "No one"}
            </span>
          </span>
        )}
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)} width={640}>
        {open && (
          <>
            <DrawerHeader
              id={displayCode(open.code)}
              title={open.title}
              chips={
                <>
                  <WorkStatusChip status={open.status} />
                  <PriorityChip priority={open.priority} />
                </>
              }
              actions={<DrawerActions job={open} setDialog={setDialog} run={run} busy={busy} repairsOn={Boolean(repairs)} />}
            />
            <DrawerBody>
              <DrawerSection title="Job">
                <DrawerFacts
                  items={[
                    { label: "Type", value: WORK_KIND_LABEL[open.kind] + (open.repeats ? ` · ${REPEAT_LABEL[open.repeats]}` : "") },
                    { label: "Assigned to", value: open.assigneeName ?? "No one yet" },
                    {
                      label: "Asset",
                      value: open.assetCode ? (
                        <Link href={`/admin/assets/${open.assetCode}`}>
                          {open.assetCode} · {open.assetName}
                        </Link>
                      ) : (
                        "—"
                      ),
                    },
                    { label: "Where", value: open.place || "—" },
                    {
                      label: "Came from",
                      value: sources[open.id] ? (
                        <>
                          {WORK_SOURCE_LABEL[open.source]} ·{" "}
                          <Link href={sources[open.id].href} className="id">
                            {sources[open.id].code}
                          </Link>
                        </>
                      ) : (
                        WORK_SOURCE_LABEL[open.source]
                      ),
                    },
                    { label: "Priority", value: PRIORITY_LABEL[open.priority] },
                    { label: "Due", value: [formatDate(open.dueOn), dueText(open.dueOn, open.status, today)].filter(Boolean).join(" · ") },
                    ...(canStartFrom(open.dueOn, open.repeats)
                      ? [{ label: "Can start from", value: formatDate(canStartFrom(open.dueOn, open.repeats)) }]
                      : []),
                    { label: "Done by", value: DONE_BY_LABEL[open.doneBy] },
                    ...(open.templateTitle ? [{ label: "Checklist", value: open.templateTitle }] : []),
                    ...(open.startedAt ? [{ label: "Started", value: `${formatDate(open.startedAt, timeZone)} ${formatTime(open.startedAt, timeZone)}` }] : []),
                    ...(open.completedAt
                      ? [{ label: "Completed", value: `${formatDate(open.completedAt, timeZone)} ${formatTime(open.completedAt, timeZone)}` }]
                      : []),
                    ...(open.cancelReason ? [{ label: "Cancelled because", value: open.cancelReason }] : []),
                  ]}
                />
              </DrawerSection>

              {repairs && (repairs.byJob[open.id]?.length || canSendFromJob(open)) ? (
                <DrawerSection title="Sent outside for repair">
                  {repairs.byJob[open.id]?.length ? (
                    <ul className="flex flex-col">
                      {repairs.byJob[open.id].map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border py-2 text-cell last:border-b-0">
                          <Link href={`/admin/outside-repairs?open=${r.id}&view=all`} className="id">
                            {r.code}
                          </Link>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate">
                              {repairWhat(r)} · {r.vendorName}
                            </span>
                            <span className="text-small text-text-3">{repairTimeText(r, today)}</span>
                          </span>
                          <RepairStateChip repair={r} today={today} />
                          {r.status === "out" && (
                            <Button size="sm" variant="secondary" onClick={() => setDialog({ mode: "return", repair: r })}>
                              <PackageCheck aria-hidden /> Record return
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-cell text-text-3">Nothing sent out from this job.</p>
                  )}
                  {repairs.byJob[open.id]?.some((r) => r.status === "out") && (
                    <p className="text-small text-text-3">The job can&apos;t be completed until everything is back.</p>
                  )}
                </DrawerSection>
              ) : null}

              <DrawerSection title="From the office">
                <Notes items={[
                  [open.kind === "corrective" ? "What's wrong" : "Scope", open.issueLogged],
                  ["Instructions to the field", open.instructions],
                ]} />
                {sources[open.id]?.photos.length ? (
                  <PhotoStrip
                    photos={sources[open.id].photos.map((p, i, all) => [all.length > 1 ? `Reported ${i + 1}` : "Reported", p] as [string, string])}
                  />
                ) : null}
              </DrawerSection>

              <DrawerSection title={`Recorded so far${open.assigneeName ? ` by ${open.assigneeName}` : ""}`}>
                <Notes items={[
                  ["Problem found", open.diagnosis],
                  ["What was done", open.solution],
                  ["Parts used", partsText(open.partsUsed) || null],
                  ["Notes", open.technicianRemarks],
                ]} />
                <PhotoStrip
                  photos={[
                    [open.kind === "housekeeping" ? "Before" : "On site", open.photos.start],
                    [open.kind === "housekeeping" ? "After" : "Completion", open.photos.completion],
                  ]}
                />
                {open.checklist.length > 0 && (
                  <ol className="mt-2 flex flex-col">
                    {open.checklist.map((item, i) => {
                      const r = open.responses[item.key];
                      const value = r?.value;
                      const shown = value === true ? "Done" : value === false || value === undefined || value === null || value === "" ? "Not done" : String(value);
                      return (
                        <li key={item.key} className="flex gap-3 border-b border-border py-2 text-cell last:border-b-0">
                          <span className="w-5 flex-none text-text-3 tabular-nums">{i + 1}.</span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span>
                              {item.text}
                              {item.mandatory && <span className="text-text-3"> · required</span>}
                            </span>
                            {r?.remarks && <span className="text-small text-text-3">{r.remarks}</span>}
                          </span>
                          <span className={cn("flex-none text-small", shown === "Not done" ? "text-text-3" : "font-medium")}>
                            {shown}
                            {r?.photo ? (
                              <>
                                {" · "}
                                <a href={evidenceSrc(r.photo)} target="_blank" rel="noreferrer">
                                  photo
                                </a>
                              </>
                            ) : (
                              ""
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </DrawerSection>

              {open.doneBy === "vendor" && (
                <DrawerSection title="Vendor job details">
                  <DrawerFacts
                    items={[
                      { label: "Vendor", value: open.vendor.name ?? "—" },
                      { label: "Vendor ticket no.", value: open.vendor.ticketNo ?? "—" },
                      { label: "Vendor technician", value: [open.vendor.techName, open.vendor.techPhone].filter(Boolean).join(" · ") || "—" },
                      { label: "Service visit", value: formatDate(open.vendor.serviceOn) || "—" },
                      { label: "Cost", value: open.vendor.cost !== null ? `${symbol} ${amount(open.vendor.cost)}` : "—" },
                      { label: "Vendor remarks", value: open.vendor.remarks ?? "—" },
                    ]}
                  />
                  <PhotoStrip photos={[["Job sheet", open.photos.jobSheet]]} />
                </DrawerSection>
              )}
            </DrawerBody>
            <DrawerFooter
              position={`${index + 1} of ${rows.length} on this page`}
              onPrevious={index > 0 ? () => setOpenId(rows[index - 1].id) : undefined}
              onNext={index < rows.length - 1 ? () => setOpenId(rows[index + 1].id) : undefined}
            />
          </>
        )}
      </DetailDrawer>

      {dialog?.mode === "create" && (
        <CreateWorkDialog
          kinds={kinds}
          initialKind={kind ?? kinds[0]}
          refs={refs}
          people={people}
          today={today}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {dialog?.mode === "assign" && <AssignDialog key={dialog.job.id} job={dialog.job} people={people} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "edit" && <EditWorkDialog key={dialog.job.id} job={dialog.job} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "resolve" && <ResolveDialog key={dialog.job.id} job={dialog.job} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "cancel" && <CancelWorkDialog key={dialog.job.id} job={dialog.job} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "send" && repairs && (
        <SendRepairDialog
          key={dialog.job.id}
          job={{ id: dialog.job.id, code: dialog.job.code, title: dialog.job.title, kind: dialog.job.kind, assetCode: dialog.job.assetCode, assetName: dialog.job.assetName }}
          vendors={repairs.vendors}
          today={today}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {dialog?.mode === "return" && <ReturnDialog key={dialog.repair.id} repair={dialog.repair} today={today} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}

function Notes({ items }: { items: [string, string | null][] }) {
  return (
    <dl className="flex flex-col gap-2.5">
      {items.map(([k, v]) => (
        <div key={k} className="flex flex-col gap-0.5">
          <dt className="text-xs text-text-3">{k}</dt>
          <dd className={cn("text-cell whitespace-pre-line", !v && "text-text-3")}>{v ?? "Not recorded"}</dd>
        </div>
      ))}
    </dl>
  );
}

type Actions = {
  job: WorkOrderRow;
  setDialog: (d: Dialog) => void;
  run: (task: () => Promise<ActionState>) => void;
  busy: boolean;
  /** Outside repairs module on. */
  repairsOn: boolean;
};

/** The actions a job offers from the desk, by kind and status. */
function available(job: WorkOrderRow, repairsOn = false) {
  const open = isOpen(job.status);
  return {
    assign: open,
    edit: open,
    resolve: open && job.kind === "corrective" && Boolean(job.assignedTo),
    startCleaning: job.kind === "housekeeping" && job.status === "scheduled" && Boolean(job.assignedTo),
    markCleaned: job.kind === "housekeeping" && open && Boolean(job.assignedTo),
    // A scheduled job is ended with Stop schedule (asset page), so the
    // schedule never sits with nothing open.
    cancel: open && job.source !== "scheduled",
    sendOut: repairsOn && canSendFromJob(job),
  };
}

function DrawerActions({ job, setDialog, run, busy, repairsOn }: Actions) {
  const can = available(job, repairsOn);
  const buttons: ReactNode[] = [];
  if (can.resolve)
    buttons.push(
      <Button key="resolve" onClick={() => setDialog({ mode: "resolve", job })}>
        <CheckCheck aria-hidden /> Log resolution
      </Button>,
    );
  if (can.startCleaning)
    buttons.push(
      <Button key="start" variant="secondary" disabled={busy} onClick={() => run(() => setCleaningStatus(job.id, "in_progress"))}>
        <Play aria-hidden /> Start cleaning
      </Button>,
    );
  if (can.markCleaned)
    buttons.push(
      <Button key="done" disabled={busy} onClick={() => run(() => setCleaningStatus(job.id, "completed"))}>
        <CheckCheck aria-hidden /> Mark done
      </Button>,
    );
  if (can.assign)
    buttons.push(
      <Button key="assign" variant={job.assignedTo ? "secondary" : "default"} onClick={() => setDialog({ mode: "assign", job })}>
        <UserPlus aria-hidden /> {job.assignedTo ? "Reassign" : "Assign"}
      </Button>,
    );
  if (can.sendOut)
    buttons.push(
      <Button key="send" variant="secondary" onClick={() => setDialog({ mode: "send", job })}>
        <Send aria-hidden /> Send for repair
      </Button>,
    );
  if (can.edit)
    buttons.push(
      <Button key="edit" variant="ghost" onClick={() => setDialog({ mode: "edit", job })}>
        <Pencil aria-hidden /> Edit
      </Button>,
    );
  if (can.cancel)
    buttons.push(
      <Button key="cancel" variant="ghost" onClick={() => setDialog({ mode: "cancel", job })}>
        <Ban aria-hidden /> Cancel job
      </Button>,
    );
  return <>{buttons}</>;
}

function RowActions({ job, onOpen, setDialog, run, busy, repairsOn }: Actions & { onOpen: () => void }) {
  const can = available(job, repairsOn);
  return (
    <>
      <DropdownMenuItem onSelect={onOpen}>
        <Eye aria-hidden /> Open details
      </DropdownMenuItem>
      {can.assign && (
        <DropdownMenuItem onSelect={() => setDialog({ mode: "assign", job })}>
          <UserPlus aria-hidden /> {job.assignedTo ? "Reassign" : "Assign"}
        </DropdownMenuItem>
      )}
      {can.resolve && (
        <DropdownMenuItem onSelect={() => setDialog({ mode: "resolve", job })}>
          <CheckCheck aria-hidden /> Log resolution
        </DropdownMenuItem>
      )}
      {can.startCleaning && (
        <DropdownMenuItem disabled={busy} onSelect={() => run(() => setCleaningStatus(job.id, "in_progress"))}>
          <Play aria-hidden /> Start cleaning
        </DropdownMenuItem>
      )}
      {can.markCleaned && (
        <DropdownMenuItem disabled={busy} onSelect={() => run(() => setCleaningStatus(job.id, "completed"))}>
          <CheckCheck aria-hidden /> Mark done
        </DropdownMenuItem>
      )}
      {can.sendOut && (
        <DropdownMenuItem onSelect={() => setDialog({ mode: "send", job })}>
          <Send aria-hidden /> Send for repair
        </DropdownMenuItem>
      )}
      {can.edit && (
        <DropdownMenuItem onSelect={() => setDialog({ mode: "edit", job })}>
          <Pencil aria-hidden /> Edit
        </DropdownMenuItem>
      )}
      {can.cancel && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ mode: "cancel", job })}>
            <Ban aria-hidden /> Cancel job…
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}
