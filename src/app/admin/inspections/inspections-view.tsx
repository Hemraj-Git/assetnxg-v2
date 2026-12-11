"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CircleCheck, CircleDot, ClipboardCheck, ClipboardList, Clock, Eye, MinusCircle, Plus, UserPlus, XCircle } from "lucide-react";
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
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { CHECKPOINT_LABEL, INSPECTION_STATUS_LABEL, RESULT_LABEL, type CheckpointValue, type InspectionResult, type InspectionStatus } from "@/lib/inspections";
import { formatCount, type TableParams } from "@/lib/table-params";
import { REPEAT_LABEL } from "@/lib/templates";
import { canStartFrom, dueText, startWindow } from "@/lib/work-orders";
import { cn } from "cn";
import { PhotoStrip } from "@/components/ui/photo-strip";
import { evidenceSrc } from "@/lib/evidence";
import type { Assignee } from "../work-orders/data";
import type { InspectionRefs, InspectionRow } from "./data";
import { AssignInspectionDialog, CancelInspectionDialog, ConductDialog, CreateInspectionDialog } from "./inspection-dialogs";
import { INSPECTIONS_TABLE, INSPECTION_VIEWS, INSPECTION_VIEW_LABEL, isOverdueInspection, type InspectionView } from "./inspections-table";

const STATUS_LOOK: Record<InspectionStatus, { tone: ChipTone; icon: typeof Clock }> = {
  scheduled: { tone: "info", icon: Clock },
  in_progress: { tone: "warning", icon: CircleDot },
  completed: { tone: "success", icon: CircleCheck },
  cancelled: { tone: "neutral", icon: Ban },
};
const RESULT_LOOK: Record<InspectionResult, { tone: ChipTone; icon: typeof Clock }> = {
  pass: { tone: "success", icon: CircleCheck },
  fail: { tone: "danger", icon: XCircle },
  not_applicable: { tone: "neutral", icon: MinusCircle },
};

const StatusChipFor = ({ status }: { status: InspectionStatus }) => (
  <StatusChip tone={STATUS_LOOK[status].tone} icon={STATUS_LOOK[status].icon}>
    {INSPECTION_STATUS_LABEL[status]}
  </StatusChip>
);
const ResultChip = ({ result }: { result: InspectionResult }) => (
  <StatusChip tone={RESULT_LOOK[result].tone} icon={RESULT_LOOK[result].icon}>
    {RESULT_LABEL[result]}
  </StatusChip>
);

type Dialog = { mode: "create" } | { mode: "assign" | "conduct" | "cancel"; inspection: InspectionRow };

export function InspectionsView({
  rows,
  total,
  params,
  view,
  counts,
  compliance,
  refs,
  people,
  today,
  timeZone,
  openId: initialOpen,
  create = false,
  inBrowser = false,
}: {
  rows: InspectionRow[];
  total: number;
  params: TableParams;
  view: InspectionView;
  counts: Record<InspectionView, number>;
  compliance: string;
  refs: InspectionRefs;
  people: Assignee[];
  today: string;
  timeZone: string;
  openId: string | null;
  /** ?create=1 (header Create menu): open the create dialog. */
  create?: boolean;
  /** Every inspection is in the browser (TanStack Query): views change the
   *  address without asking the server. */
  inBrowser?: boolean;
}) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [dialog, setDialog] = useState<Dialog | null>(create && refs.templates.length > 0 ? { mode: "create" } : null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [, startTransition] = useTransition();
  const index = rows.findIndex((r) => r.id === openId);
  const open = index >= 0 ? rows[index] : null;
  const done = (message: string) => {
    setDialog(null);
    setNotice({ error: null, success: message });
  };
  function setView(v: InspectionView) {
    const next = new URLSearchParams(window.location.search);
    if (v === "open") next.delete("view");
    else next.set("view", v);
    next.delete("page");
    next.delete("open");
    if (inBrowser) return replaceQuery(next);
    const qs = next.toString();
    startTransition(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  }

  const isOpen = (i: InspectionRow) => i.status === "scheduled" || i.status === "in_progress";
  const can = (i: InspectionRow) => ({
    conduct: isOpen(i) && Boolean(i.assignedTo),
    assign: isOpen(i),
    // Scheduled ones are ended with Stop schedule (asset page).
    cancel: isOpen(i) && !i.scheduled,
  });

  const columns: ColumnDef<InspectionRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "title",
      header: "Inspection",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="max-w-[280px] truncate font-medium">{row.original.title}</span>
          <span className="truncate text-small text-text-3">
            {row.original.scheduled && row.original.repeats ? `${REPEAT_LABEL[row.original.repeats]} schedule` : "One-off"}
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
      header: "Inspector",
      meta: { priority: 1 },
      cell: ({ row }) => <span className={cn("block max-w-[160px] truncate", !row.original.assigneeName && "text-text-3")}>{row.original.assigneeName ?? "No one"}</span>,
    },
    {
      id: "due",
      header: "Due",
      meta: { priority: 0 },
      cell: ({ row }) => {
        const hint = dueText(row.original.dueOn, row.original.status, today);
        return (
          <span className="flex flex-col tabular-nums">
            <span>{formatDate(row.original.dueOn)}</span>
            {hint && <span className={cn("text-small", isOverdueInspection(row.original, today) ? "font-medium text-danger-ink" : "text-text-3")}>{hint}</span>}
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
    { id: "status", header: "Status", meta: { priority: 0 }, cell: ({ row }) => <StatusChipFor status={row.original.status} /> },
    {
      id: "result",
      header: "Result",
      meta: { priority: 1 },
      cell: ({ row }) => (row.original.result ? <ResultChip result={row.original.result} /> : <span className="text-small text-text-3">—</span>),
    },
  ];

  const kpis: { label: string; value: string; tone?: string; view?: InspectionView }[] = [
    { label: "Open", value: formatCount(counts.open), view: "open" },
    { label: "Overdue", value: formatCount(counts.overdue), tone: counts.overdue ? "text-danger-ink" : undefined, view: "overdue" },
    { label: "No inspector", value: formatCount(counts.unassigned), tone: counts.unassigned ? "text-warning-ink" : undefined, view: "unassigned" },
    { label: "Compliance", value: compliance },
  ];

  return (
    <>
      <NoticeToast notice={notice} />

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
            {!k.view && <span className="text-small text-text-3">passed ÷ completed</span>}
          </button>
        ))}
      </div>

      <nav aria-label="Inspections" className="flex gap-1 overflow-x-auto border-b border-border">
        {INSPECTION_VIEWS.map((v) => (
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
            {INSPECTION_VIEW_LABEL[v]}
            <span className="text-xs text-text-3 tabular-nums">{formatCount(counts[v])}</span>
          </button>
        ))}
      </nav>

      <DataTable
        id="inspections"
        noun={{ one: "inspection", many: "inspections" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={INSPECTIONS_TABLE}
        searchPlaceholder="Search number, checklist, asset, place or inspector"
        inBrowser={inBrowser}
        openRowId={openId}
        onOpenRow={(r) => setOpenId((cur) => (cur === r.id ? null : r.id))}
        empty={
          counts.all === 0 ? (
            <TableMessage
              icon={ClipboardCheck}
              actions={
                refs.templates.length > 0 ? (
                  <Button onClick={() => setDialog({ mode: "create" })}>
                    <Plus aria-hidden /> New inspection
                  </Button>
                ) : undefined
              }
            >
              {refs.templates.length > 0
                ? "No inspections yet. Start schedules for your assets, or create a one-off inspection."
                : "Add an inspection checklist in Checklist templates first."}
            </TableMessage>
          ) : undefined
        }
        toolbar={
          refs.templates.length > 0 ? (
            <Button onClick={() => setDialog({ mode: "create" })}>
              <Plus aria-hidden /> New inspection
            </Button>
          ) : undefined
        }
        rowMenu={(r) => (
          <>
            <DropdownMenuItem onSelect={() => setOpenId(r.id)}>
              <Eye aria-hidden /> Open report
            </DropdownMenuItem>
            {can(r).conduct && (
              <DropdownMenuItem onSelect={() => setDialog({ mode: "conduct", inspection: r })}>
                <ClipboardList aria-hidden /> Conduct inspection
              </DropdownMenuItem>
            )}
            {can(r).assign && (
              <DropdownMenuItem onSelect={() => setDialog({ mode: "assign", inspection: r })}>
                <UserPlus aria-hidden /> {r.assignedTo ? "Reassign" : "Assign inspector"}
              </DropdownMenuItem>
            )}
            {can(r).cancel && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ mode: "cancel", inspection: r })}>
                  <Ban aria-hidden /> Cancel…
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            {r.result ? <ResultChip result={r.result} /> : <StatusChipFor status={r.status} />}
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
              id={open.code}
              title={open.title}
              chips={
                <>
                  <StatusChipFor status={open.status} />
                  {open.result && <ResultChip result={open.result} />}
                </>
              }
              actions={
                <>
                  {can(open).conduct && (
                    <Button onClick={() => setDialog({ mode: "conduct", inspection: open })}>
                      <ClipboardList aria-hidden /> Conduct
                    </Button>
                  )}
                  {can(open).assign && (
                    <Button variant={open.assignedTo ? "secondary" : "default"} onClick={() => setDialog({ mode: "assign", inspection: open })}>
                      <UserPlus aria-hidden /> {open.assignedTo ? "Reassign" : "Assign inspector"}
                    </Button>
                  )}
                  {can(open).cancel && (
                    <Button variant="ghost" onClick={() => setDialog({ mode: "cancel", inspection: open })}>
                      <Ban aria-hidden /> Cancel
                    </Button>
                  )}
                </>
              }
            />
            <DrawerBody>
              <DrawerSection title="Inspection">
                <DrawerFacts
                  items={[
                    { label: "Checklist", value: `${open.templateTitle ?? "Deleted checklist"}${open.templateVersion ? ` · v${open.templateVersion}` : ""}` },
                    {
                      label: "Asset",
                      value: open.assetCode ? <Link href={`/admin/assets/${open.assetCode}`}>{open.assetCode} · {open.assetName}</Link> : "—",
                    },
                    { label: "Where", value: open.place || "—" },
                    { label: "Inspector", value: open.assigneeName ?? "No one yet" },
                    { label: "Due", value: [formatDate(open.dueOn), dueText(open.dueOn, open.status, today)].filter(Boolean).join(" · ") },
                    ...(canStartFrom(open.dueOn, open.repeats) ? [{ label: "Can start from", value: formatDate(canStartFrom(open.dueOn, open.repeats)) }] : []),
                    { label: "Came from", value: open.scheduled ? "Schedule (stop it on the asset page)" : "Desk" },
                    ...(open.startedAt ? [{ label: "Started", value: `${formatDate(open.startedAt, timeZone)} ${formatTime(open.startedAt, timeZone)}` }] : []),
                    ...(open.completedAt ? [{ label: "Completed", value: `${formatDate(open.completedAt, timeZone)} ${formatTime(open.completedAt, timeZone)}` }] : []),
                    ...(open.cancelReason ? [{ label: "Cancelled because", value: open.cancelReason }] : []),
                    ...(open.correctiveJob
                      ? [{ label: "Corrective job", value: <Link href={`/admin/work-orders?open=${open.correctiveJob.id}&view=all`}>{open.correctiveJob.code ?? "Pending Assignment"}</Link> }]
                      : []),
                  ]}
                />
              </DrawerSection>
              <DrawerSection title="Report">
                <dl className="flex flex-col gap-2.5">
                  {[
                    ["Instructions", open.instructions],
                    ["Remarks", open.remarks],
                  ].map(([k, v]) => (
                    <div key={k as string} className="flex flex-col gap-0.5">
                      <dt className="text-xs text-text-3">{k}</dt>
                      <dd className={cn("text-cell whitespace-pre-line", !v && "text-text-3")}>{v || "Not recorded"}</dd>
                    </div>
                  ))}
                </dl>
                <PhotoStrip photos={[["Start", open.photos.start], ["End", open.photos.end]]} />
                <ol className="mt-2 flex flex-col">
                  {open.checklist.map((c, i) => {
                    const a = open.answers[c.key] ?? {};
                    const value = a.value as CheckpointValue | undefined;
                    return (
                      <li key={c.key} className="flex gap-3 border-b border-border py-2 text-cell last:border-b-0">
                        <span className="w-5 flex-none text-text-3 tabular-nums">{i + 1}.</span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span>{c.text}</span>
                          {a.remarks && <span className={cn("text-small", value === "fail" ? "text-danger-ink" : "text-text-3")}>{a.remarks}</span>}
                        </span>
                        <span
                          className={cn(
                            "flex-none text-small font-semibold",
                            value === "fail" ? "text-danger-ink" : value === "pass" ? "text-success-ink" : "text-text-3",
                          )}
                        >
                          {value ? CHECKPOINT_LABEL[value].toUpperCase() : "Not answered"}
                          {a.photo ? (
                            <>
                              {" · "}
                              <a href={evidenceSrc(a.photo)} target="_blank" rel="noreferrer">
                                photo
                              </a>
                            </>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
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

      {dialog?.mode === "create" && <CreateInspectionDialog refs={refs} people={people} today={today} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "assign" && (
        <AssignInspectionDialog key={dialog.inspection.id} inspection={dialog.inspection} people={people} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.mode === "conduct" && <ConductDialog key={dialog.inspection.id} inspection={dialog.inspection} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.mode === "cancel" && <CancelInspectionDialog key={dialog.inspection.id} inspection={dialog.inspection} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}
