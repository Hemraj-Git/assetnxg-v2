"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, Circle, CircleCheck, CircleSlash, CircleX, FileText, Hourglass, Pencil, Plus, Send, ShoppingCart, Undo2, X, type LucideIcon } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DetailDrawer, DrawerFacts, DrawerHeader, DrawerSection, DrawerTabs, StageBar } from "@/components/ui/detail-drawer";
import { purchaseStages } from "@/lib/procurement-stages";
import { purchaseJourney } from "@/lib/purchase-file";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { formatDate, formatTime, todayIso } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { isQuotationStep, type NextStep } from "@/lib/next-step";
import { APPROVAL_STATUS_LABEL, PO_STATUS_LABEL, STAGE_LABEL, URGENT_BASIS_LABEL, ITEM_TYPE_LABEL, isEditable, isWithdrawable, quoteExpired, sendBackText, urgentClock, type ApprovalStage, type ApprovalStatus } from "@/lib/procurement";
import { DOCUMENT_STATUS_LABEL, documentsText } from "@/lib/payments";
import { createPurchaseOrder } from "@/lib/po-actions";
import { decideApproval, submitRequisition, withdrawRequisition, type Decision } from "@/lib/requisition-actions";
import type { ApprovalStep, RequisitionDetail, RequisitionRow } from "@/lib/requisitions-server";
import { formatCount, type TableParams } from "@/lib/table-params";
import { cn } from "cn";
import { CheckWork } from "@/components/procurement/check-work";
import { KindChip, RequisitionChip, UrgentChip } from "../requisition-chip";
import { QuotationsSection } from "./quotations-section";
import { RequisitionDialog } from "./requisition-dialog";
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
export type ListedRow = RequisitionRow & { next: NextStep | null };

type Notice = { error: string | null; success: string | null };

export function RequisitionsView({
  rows,
  total,
  params,
  view,
  fixed,
  defaultView = "waiting",
  counts,
  waiting = false,
  open,
  openNext,
  create = false,
  me,
  currency,
  timeZone,
  vendors,
  handlesQuotations,
  isPm,
  poDesk,
  now,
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
  open: RequisitionDetail | null;
  /** What I do next on the open one. */
  openNext: NextStep | null;
  /** Opened to raise a new one (?create=1). */
  create?: boolean;
  me: string;
  currency: string;
  timeZone: string;
  vendors: { id: string; name: string }[];
  /** The Procurement Executive or Manager: records quotations and sends them to the HOD. */
  handlesQuotations: boolean;
  /** The Procurement Manager: selects the vendor on urgent requests, generates the PO. */
  isPm: boolean;
  /** Uses the purchase-order page (the procurement roles; not Admins only). */
  poDesk: boolean;
  /** When the page was made (ISO), for the urgent clock. */
  now: string;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [form, setForm] = useState<{ editing: RequisitionDetail | null } | null>(null);
  // ?create=1 opens the empty form; closing it takes that out of the address.
  const [createClosed, setCreateClosed] = useState(false);
  if (!create && createClosed) setCreateClosed(false);
  const raising = form ?? (create && !createClosed ? { editing: null } : null);
  const closeForm = () => {
    setForm(null);
    if (create) setCreateClosed(true);
  };
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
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
  const run = (task: () => Promise<Notice>) => start(async () => setNotice(await task()));
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;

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
            <span aria-hidden className="flex gap-0.5">
              {steps.map((st) => (
                <span key={st.key} className={cn("h-1 flex-1 rounded-full", st.state === "done" ? "bg-success" : st.state === "current" ? "bg-primary" : st.state === "stopped" ? "bg-danger" : "bg-border")} />
              ))}
            </span>
            <RequisitionChip status={row.original.status} />
          </span>
        );
      },
    },
    { id: "raised", header: "Raised", meta: { priority: 3 }, cell: ({ row }) => <span className="tabular-nums text-text-2">{formatDate(row.original.createdAt, timeZone)}</span> },
  ];

  const latestRound = open ? Math.max(0, ...open.steps.map((s) => s.round)) : 0;
  const current = open?.steps.filter((s) => s.round === latestRound) ?? [];
  const earlier = open?.steps.filter((s) => s.round !== latestRound) ?? [];
  const mine = open !== null && open.requesterId === me;
  // When the next step is in the quotations, the drawer starts with them.
  const quotesFirst = isQuotationStep(openNext);
  const quotations = open && (
    <DrawerSection title="Quotations">
      <QuotationsSection
        key={open.id}
        req={open}
        vendors={vendors}
        canHandle={handlesQuotations}
        isPm={isPm}
        canSelect={open.myStage === "selection"}
        currency={currency}
        onNotice={setNotice}
      />
    </DrawerSection>
  );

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
        openRowId={open?.id ?? null}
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

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go({ open: null })} layout="wide">
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.title}
              stages={<StageBar label="Where it stands" stages={purchaseStages(open.status, open.purchaseOrder?.status ?? null)} />}
              chips={
                <>
                  <RequisitionChip status={open.status} />
                  <KindChip kind={open.kind} />
                  {open.urgent && <UrgentChip submittedAt={open.submittedAt} closedAt={open.closedAt} now={now} />}
                </>
              }
              actions={
                <>
                  {open.myApprovalId && (
                    <>
                      {open.myStage !== "selection" && (
                        <Button onClick={() => setDeciding("approve")}>
                          <Check aria-hidden /> Approve
                        </Button>
                      )}
                      <Button variant="secondary" onClick={() => setDeciding("send_back")}>
                        <Undo2 aria-hidden /> {open.myStage === "selection" ? "Ask for more quotations" : "Send back"}
                      </Button>
                      <Button variant="ghost" onClick={() => setDeciding("reject")}>
                        <X aria-hidden /> Reject
                      </Button>
                    </>
                  )}
                  {mine && isEditable(open.status) && (
                    <>
                      <Button variant={open.myApprovalId ? "secondary" : "default"} disabled={busy} onClick={() => run(() => submitRequisition(open.id))}>
                        <Send aria-hidden /> Send for approval
                      </Button>
                      <Button variant="secondary" onClick={() => setForm({ editing: open })}>
                        <Pencil aria-hidden /> Change
                      </Button>
                    </>
                  )}
                  {mine && isWithdrawable(open.status) && (
                    <Button variant="ghost" onClick={() => setWithdrawing(true)}>
                      Withdraw
                    </Button>
                  )}
                </>
              }
            />
            {/* Owner, 10-12-2026: a wide window with the stages on top and the
                parts in tabs, instead of one long drawer. */}
            <DrawerTabs
              key={open.id}
              initial={quotesFirst ? "quotations" : "overview"}
              tabs={[
                {
                  id: "overview",
                  label: "Requisition",
                  content: <>
              {mine && open.purchaseOrder && open.serviceChecks[0]?.status === "waiting" && (
                <DrawerSection title="For you to check">
                  <CheckWork key={open.serviceChecks[0].id} checkId={open.serviceChecks[0].id} poId={open.purchaseOrder.id} photos={open.servicePhotos} where={[...new Set(open.items.flatMap((i) => (i.roomName ? [i.roomName] : [])))].join(", ") || null} />
                </DrawerSection>
              )}
              <DrawerSection title="Requisition">
                <DrawerFacts
                  items={[
                    { label: "Department", value: open.departmentName },
                    { label: "Raised by", value: `${open.requesterName}, ${when(open.createdAt)}` },
                    { label: "Needed by", value: open.neededBy ? formatDate(open.neededBy) : "—" },
                    { label: "Estimate", value: `${currency} ${formatAmount(open.estimatedTotal)}` },
                    { label: "Why", value: open.justification ?? "—" },
                    ...(open.urgent
                      ? [
                          {
                            label: "Urgent because",
                            value: [open.urgentBasis ? URGENT_BASIS_LABEL[open.urgentBasis] : null, open.urgentImpact].filter(Boolean).join(": "),
                          },
                          ...(open.submittedAt ? [{ label: "Urgent clock", value: urgentClock(open.submittedAt, open.closedAt, new Date(now)).text }] : []),
                        ]
                      : []),
                    ...(open.closedReason ? [{ label: open.status === "rejected" ? "Rejected because" : "Withdrawn because", value: open.closedReason }] : []),
                  ]}
                />
              </DrawerSection>
              <DrawerSection title={`Items (${open.items.length})`}>
                <table className="w-full text-cell">
                  <thead className="text-left text-xs text-text-3">
                    <tr>
                      <th className="pb-1 font-normal">Item</th>
                      <th className="pb-1 text-right font-normal">Qty</th>
                      <th className="pb-1 text-right font-normal">Each ({currency})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {open.items.map((i) => (
                      <tr key={i.id} className="border-t border-border align-top">
                        <td className="py-1.5 pr-2">
                          {i.description}
                          <span className="block text-xs text-text-3">
                            {ITEM_TYPE_LABEL[i.itemType]}
                            {i.roomName ? ` · ${i.roomName}` : ""}
                          </span>
                          {i.specs && <span className="block text-small text-text-3">{i.specs}</span>}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {i.quantity} {i.unit}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">{i.estUnitCost ? formatAmount(i.estUnitCost) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DrawerSection>
              {open.toRegister.length > 0 && (
                <DrawerSection title="Assets to register">
                  <p className="text-cell">
                    {open.toRegister.length === 1
                      ? "1 asset was issued and isn't on the asset list yet."
                      : `${open.toRegister.length} assets were issued and aren't on the asset list yet.`}{" "}
                    <Link href="/admin/procurement/assets-to-register">{mine ? "Register" : "See them"}</Link>
                  </p>
                </DrawerSection>
              )}
                  </>,
                },
                { id: "quotations", label: "Quotations", count: open.quotations.filter((q) => q.status === "received").length, content: quotations },
                {
                  id: "order",
                  label: "Order and delivery",
                  hidden: !(open.purchaseOrder || (isPm && open.status === "approved") || open.issues.length > 0 || open.documents.length > 0),
                  content: <>
              {(open.purchaseOrder || (isPm && open.status === "approved")) && (
                <DrawerSection title="Purchase order">
                  {open.purchaseOrder ? (
                    <p className="text-cell">
                      {poDesk ? (
                        <Link href={`/admin/procurement/purchase-orders?open=${open.purchaseOrder.id}&view=all`} className="id">
                          {open.purchaseOrder.code}
                        </Link>
                      ) : (
                        <span className="id">{open.purchaseOrder.code}</span>
                      )}{" "}
                      · {PO_STATUS_LABEL[open.purchaseOrder.status]}
                    </p>
                  ) : (
                    <div className="flex flex-col items-start gap-2">
                      <p className="text-small text-text-2">Every approval is in. Generate the purchase order from the selected quotation; Accounts approves it next.</p>
                      {(() => {
                        const q = open.quotations.find((x) => x.id === open.chosenQuotationId);
                        return q && quoteExpired(q.validUntil, todayIso(timeZone)) ? (
                          <p className="text-small font-medium text-warning-ink">
                            The selected quotation expired on {formatDate(q.validUntil ?? "")}. Check the vendor still holds the price before ordering.
                          </p>
                        ) : null;
                      })()}
                      <Button
                        disabled={busy}
                        onClick={() =>
                          start(async () => {
                            const r = await createPurchaseOrder(open.id);
                            setNotice(r);
                            if (r.id) router.push(`/admin/procurement/purchase-orders?open=${r.id}`);
                          })
                        }
                      >
                        <FileText aria-hidden /> Generate purchase order
                      </Button>
                    </div>
                  )}
                </DrawerSection>
              )}
              {open.issues.length > 0 && (
                <DrawerSection title="Issued to the requester">
                  <ul className="flex flex-col gap-1.5 text-cell">
                    {open.issues.map((i) => (
                      <li key={i.id}>
                        <span className="id">{i.code}</span> · {when(i.issuedAt)}
                        {i.issuedByName ? ` · ${i.issuedByName}` : ""}
                        <span className="block text-small text-text-2">{i.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}`).join(", ")}</span>
                      </li>
                    ))}
                  </ul>
                </DrawerSection>
              )}
              {open.documents.length > 0 && (
                <DrawerSection title="Documents from the vendor">
                  <p className="text-small text-text-2">{documentsText(open.documents)}</p>
                  <ul className="flex flex-col gap-1 text-cell">
                    {open.documents.map((d) => (
                      <li key={d.id}>
                        {d.label} <span className="text-text-3">· {DOCUMENT_STATUS_LABEL[d.status]}</span>
                        {d.status === "waived" && d.note ? <span className="block text-small text-text-2">“{d.note}”</span> : null}
                      </li>
                    ))}
                  </ul>
                </DrawerSection>
              )}
                  </>,
                },
                {
                  id: "approvals",
                  label: "Approvals and history",
                  count: open.events.length,
                  content: <>
              <DrawerSection title="Approvals">
                {current.length === 0 ? (
                  <p className="text-small text-text-3">{open.status === "draft" ? "Not sent yet." : "No approval was needed."}</p>
                ) : (
                  <Steps steps={current} when={when} />
                )}
                {earlier.length > 0 && (
                  <details className="text-small">
                    <summary className="cursor-pointer text-text-2">Earlier rounds ({new Set(earlier.map((s) => s.round)).size})</summary>
                    <div className="mt-2">
                      <Steps steps={earlier} when={when} />
                    </div>
                  </details>
                )}
              </DrawerSection>
              <DrawerSection title={`History (${open.events.length})`}>
                {open.events.length === 0 ? (
                  <p className="text-small text-text-3">Nothing recorded yet.</p>
                ) : (
                  <ol className="flex flex-col gap-2 border-l border-border pl-3 text-cell">
                    {open.events.map((e) => (
                      <li key={e.id} className="relative">
                        <span aria-hidden className="absolute top-1.5 -left-[17px] size-2 rounded-full bg-border-strong" />
                        <span className="block text-text">
                          {e.summary}
                          {e.amount !== null ? <span className="text-text-2 tabular-nums"> · {currency} {formatAmount(e.amount)}</span> : null}
                        </span>
                        <span className="block text-xs text-text-3">
                          {when(e.at)}
                          {e.actorName ? ` · ${e.actorName}` : ""}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </DrawerSection>
                  </>,
                },
              ]}
            />
          </>
        )}
      </DetailDrawer>

      {raising && (
        <RequisitionDialog
          editing={raising.editing}
          currency={currency}
          onClose={() => {
            closeForm();
            if (create) go({ create: null });
          }}
          onDone={(message, id) => {
            closeForm();
            setNotice({ error: null, success: message });
            if (id || create) go({ create: null, ...(id ? { open: id } : {}) });
          }}
        />
      )}

      {open && deciding && (
        <DecideDialog
          decision={deciding}
          code={open.code}
          stage={open.myStage}
          urgent={open.urgent}
          onClose={() => setDeciding(null)}
          onDecide={(remarks) =>
            start(async () => {
              const r = await decideApproval(open.myApprovalId!, deciding, remarks);
              setNotice(r);
              if (!r.error) setDeciding(null);
            })
          }
          pending={busy}
        />
      )}

      {open && withdrawing && (
        <DecideDialog
          decision="withdraw"
          code={open.code}
          onClose={() => setWithdrawing(false)}
          onDecide={(reason) =>
            start(async () => {
              const r = await withdrawRequisition(open.id, reason);
              setNotice(r);
              if (!r.error) setWithdrawing(false);
            })
          }
          pending={busy}
        />
      )}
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
