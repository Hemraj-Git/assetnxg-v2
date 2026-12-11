"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Circle, CircleCheck, CircleSlash, CircleX, Hourglass, Plus, ShoppingCart, Undo2, type LucideIcon } from "lucide-react";
import { replaceQuery } from "@/lib/use-url-query";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import type { NextStep } from "@/lib/next-step";
import { APPROVAL_STATUS_LABEL, STAGE_LABEL, sendBackText, type ApprovalStage, type ApprovalStatus } from "@/lib/procurement";
import { purchaseJourney } from "@/lib/purchase-file";
import { JourneyStrip } from "@/components/procurement/journey-bar";
import type { Decision } from "@/lib/requisition-actions";
import type { ApprovalStep, RequisitionRow } from "@/lib/requisitions-server";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { KindChip, RequisitionChip, UrgentChip } from "../requisition-chip";
import { REQUISITIONS_TABLE, REQUISITION_VIEWS, WAITING_TABLE, type RequisitionView } from "./requisitions-table";

const STEP_LOOK: Record<ApprovalStatus, { tone: ChipTone; icon: LucideIcon }> = {
  waiting: { tone: "neutral", icon: Circle },
  pending: { tone: "info", icon: Hourglass },
  approved: { tone: "success", icon: CircleCheck },
  sent_back: { tone: "warning", icon: Undo2 },
  rejected: { tone: "danger", icon: CircleX },
  cancelled: { tone: "neutral", icon: CircleSlash },
};

/** A requisition with what I do next on it. */
/** A requisition with what I do next on it. */
export type ListedRow = RequisitionRow & { next: NextStep | null };

type Notice = { error: string | null; success: string | null };

/** The list of purchases (owner, 10-12-2026): each row opens its purchase file. */
export function RequisitionsView({
  rows,
  total,
  params,
  view,
  fixed,
  defaultView = "waiting",
  counts,
  waiting = false,
  currency,
  timeZone,
  now,
  inBrowser = false,
}: {
  rows: ListedRow[];
  total: number;
  params: TableParams;
  view: RequisitionView;
  /** A page with one list of its own (Waiting for me, My department): no tabs, its own empty text. */
  fixed?: { empty: string };
  /** The view an address without ?view= shows. */
  defaultView?: RequisitionView;
  counts: Record<RequisitionView, number>;
  /** The list of what waits for me: what to do, the longest waiting first. */
  waiting?: boolean;
  currency: string;
  timeZone: string;
  /** When the page was made (ISO), for the urgent clock. */
  now: string;
  /** Every requisition is in the browser (TanStack Query). */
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

  const columns: ColumnDef<ListedRow, unknown>[] = [
    { id: "code", header: "Number", meta: { priority: 0, sticky: true }, cell: ({ row }) => <span className="id">{row.original.code}</span> },
    {
      id: "title",
      header: "What",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{row.original.title}</span>
          <span className="truncate text-small text-text-3">
            {row.original.departmentName} · {row.original.requesterName}
          </span>
        </span>
      ),
    },
    {
      id: "kind",
      header: "Type",
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-1">
          <KindChip kind={row.original.kind} />
          {row.original.urgent && <UrgentChip submittedAt={row.original.submittedAt} closedAt={row.original.closedAt} now={now} />}
        </span>
      ),
    },
    {
      id: "total",
      header: `Estimate (${currency})`,
      meta: { priority: 1, align: "end" },
      cell: ({ row }) => <span className="tabular-nums">{formatAmount(row.original.estimatedTotal)}</span>,
    },
    waiting
      ? {
          id: "next",
          header: "What to do",
          meta: { priority: 0 },
          cell: ({ row }) => (
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-primary-ink">{row.original.next?.label ?? "—"}</span>
              <span className="text-small text-text-3 tabular-nums">Since {formatDate(row.original.waitingSince, timeZone)}</span>
            </span>
          ),
        }
      : {
          id: "step",
          header: "Now with",
          meta: { priority: 2 },
          cell: ({ row }) =>
            row.original.next ? (
              <span className="font-medium text-primary-ink">You · {row.original.next.label}</span>
            ) : (
              <span className="text-text-2">{row.original.currentStep ?? "—"}</span>
            ),
        },
    {
      id: "status",
      header: "Where it stands",
      meta: { priority: 0 },
      cell: ({ row }) => {
        // The purchase file's journey, small (owner, 10-12-2026).
        const steps = purchaseJourney({ status: row.original.status, poStatus: row.original.poStatus, kind: row.original.kind, urgent: row.original.urgent, showPayments: false });
        return (
          <span className="flex min-w-[150px] flex-col gap-1.5">
            <JourneyStrip steps={steps} />
            <RequisitionChip status={row.original.status} />
          </span>
        );
      },
    },
    { id: "raised", header: "Raised", meta: { priority: 3 }, cell: ({ row }) => <span className="tabular-nums text-text-2">{formatDate(row.original.createdAt, timeZone)}</span> },
  ];

  return (
    <>
      <NoticeToast notice={notice} />

      {!fixed && (
      <nav aria-label="Requisition views" className="flex gap-1 overflow-x-auto border-b border-border">
        {REQUISITION_VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            aria-current={view === v.key ? "page" : undefined}
            onClick={() => go({ view: v.key === defaultView ? null : v.key, page: null, open: null })}
            className={cn(
              "-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] font-medium",
              view === v.key ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
            )}
          >
            {v.label}
            {counts[v.key] > 0 && (
              <span className={cn("rounded-xs px-1.5 text-xs leading-[18px] tabular-nums", v.key === "waiting" ? "bg-primary-weak text-primary-ink" : "bg-sunken text-text-2")}>
                {formatCount(counts[v.key])}
              </span>
            )}
          </button>
        ))}
      </nav>
      )}

      <DataTable
        id={waiting ? "requisitions-waiting" : "requisitions"}
        noun={{ one: "requisition", many: "requisitions" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.id}
        params={params}
        defaults={waiting ? WAITING_TABLE : REQUISITIONS_TABLE}
        searchPlaceholder="Search number, title, department or person"
        inBrowser={inBrowser}
        openRowId={null}
        onOpenRow={(r) => router.push(`/admin/procurement/${encodeURIComponent(r.code)}`)}
        empty={
          <TableMessage icon={ShoppingCart}>
            {fixed ? fixed.empty : view === "waiting" ? "No requisition is waiting for you." : view === "mine" ? "You haven't raised a requisition yet." : view === "sent_back" ? "No request is with its requester to change." : "No requisitions here."}
          </TableMessage>
        }
        toolbar={
          <Button asChild>
            <Link href="/admin/procurement/new">
              <Plus aria-hidden /> New purchase request
            </Link>
          </Button>
        }
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="id text-text-3">{r.code}</span>
            <RequisitionChip status={r.status} className="justify-self-end" />
            <span className="col-span-2 text-sm font-medium">{r.title}</span>
            <span className="col-span-2 text-small text-text-2 tabular-nums">
              {r.departmentName} · {currency} {formatAmount(r.estimatedTotal)}
              {r.next ? ` · ${r.next.label}` : ""}
            </span>
            <span className="col-span-2 flex flex-wrap gap-1">
              <KindChip kind={r.kind} />
              {r.urgent && <UrgentChip submittedAt={r.submittedAt} closedAt={r.closedAt} now={now} />}
            </span>
          </span>
        )}
      />

    </>
  );
}

export function Steps({ steps, when }: { steps: ApprovalStep[]; when: (ts: string) => string }) {
  return (
    <ol className="flex flex-col gap-2.5">
      {steps.map((s) => (
        <li key={s.id} className="flex flex-col gap-0.5 border-l-2 border-border pl-3">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] font-medium">
              {STAGE_LABEL[s.stage]} · {s.label}
            </span>
            <StatusChip tone={STEP_LOOK[s.status].tone} icon={STEP_LOOK[s.status].icon}>
              {APPROVAL_STATUS_LABEL[s.status]}
            </StatusChip>
          </span>
          {s.routeNote && <span className="text-small text-text-3">{s.routeNote}</span>}
          {s.decidedAt && (
            <span className="text-small text-text-2">
              {s.decidedByName}, {when(s.decidedAt)}
              {s.remarks ? `: “${s.remarks}”` : ""}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

const DECIDE_TEXT: Record<Decision | "withdraw", { title: string; label: string; button: string; required: boolean }> = {
  approve: { title: "Approve", label: "Remarks", button: "Approve", required: false },
  send_back: { title: "Send back", label: "What should change?", button: "Send back", required: true },
  reject: { title: "Reject", label: "Why is it rejected?", button: "Reject", required: true },
  withdraw: { title: "Withdraw", label: "Why? (optional)", button: "Withdraw", required: false },
};


export function DecideDialog({
  decision,
  code,
  stage = null,
  urgent = false,
  onClose,
  onDecide,
  pending,
}: {
  decision: Decision | "withdraw";
  code: string;
  stage?: ApprovalStage | null;
  urgent?: boolean;
  onClose: () => void;
  onDecide: (remarks: string) => void;
  pending: boolean;
}) {
  const t = decision === "send_back" && stage === "selection" ? { ...DECIDE_TEXT.send_back, title: "Ask for more quotations on", label: "What's missing?", button: "Send back" } : DECIDE_TEXT[decision];
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const missing = t.required && !remarks.trim();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">
            {t.title} {code}
          </DialogTitle>
          <DialogDescription>
            {decision === "send_back"
              ? sendBackText(stage, urgent)
              : decision === "reject"
                ? "It closes. The requester is told your reason."
                : decision === "withdraw"
                  ? "It stops here; any approvals still open are cancelled."
                  : "It moves to the next step."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="decide-remarks" className="text-[13px] font-medium">
            {t.label}
          </label>
          <textarea
            id="decide-remarks"
            rows={3}
            maxLength={1000}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            aria-invalid={tried && missing ? true : undefined}
            className={cn(inputClass, "h-auto min-h-20 py-2")}
          />
          {tried && missing && <p className="text-xs font-medium text-danger">Say why, so they know what to change.</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={decision === "reject" || decision === "withdraw" ? "destructive" : "default"}
            loading={pending}
            onClick={() => {
              setTried(true);
              if (!missing) onDecide(remarks);
            }}
          >
            {t.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
