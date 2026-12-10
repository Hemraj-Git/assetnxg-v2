"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { ArrowRight, Check, ChevronDown, Download, FileText, Pencil, Send, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DrawerFacts } from "@/components/ui/detail-drawer";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { CheckWork } from "@/components/procurement/check-work";
import { formatDate, formatTime } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { DOCUMENT_STATUS_LABEL, documentsText, isDue, leftToRequest } from "@/lib/payments";
import { ITEM_TYPE_LABEL, PO_STATUS_LABEL, URGENT_BASIS_LABEL, isWithdrawable, quoteExpired, sendBackText, urgentClock } from "@/lib/procurement";
import { journeyAt, myTasks, purchaseJourney, startSection, whoIsNext, WAITING_ON_VENDOR, type JourneyKey, type MyTask, type SectionKey } from "@/lib/purchase-file";
import type { PurchaseFileData } from "@/lib/purchase-file-server";
import { cancelPurchaseOrder, createPurchaseOrder, decidePurchaseOrder, issuePurchaseOrder, submitPurchaseOrder, updatePurchaseOrder } from "@/lib/po-actions";
import { decideApproval, submitRequisition, withdrawRequisition } from "@/lib/requisition-actions";
import { cn } from "cn";
import { ProcurementFilesPanel } from "../procurement-files-panel";
import { KindChip, RequisitionChip, UrgentChip } from "../requisition-chip";
import { DocumentsSection } from "../purchase-orders/documents-section";
import { EvaluationSection } from "../purchase-orders/evaluation-section";
import { IssueSection } from "../purchase-orders/issue-section";
import { PaymentSection } from "../purchase-orders/payment-section";
import { SimpleDialog } from "../purchase-orders/po-dialogs";
import { PoTerms } from "../purchase-orders/po-terms";
import { ChangeDialog, PoChip } from "../purchase-orders/po-view";
import { ReceiptsSection } from "../purchase-orders/receipts-section";
import { ServiceSection } from "../purchase-orders/service-section";
import { VendorUpdates } from "../purchase-orders/vendor-updates";
import { QuotationsSection } from "../requisitions/quotations-section";
import { RequisitionDialog } from "../requisitions/requisition-dialog";
import { DecideDialog, Steps } from "../requisitions/requisitions-view";
import { JourneyBar } from "./journey-bar";

type Notice = { error: string | null; success: string | null };

const NOT_SENT = ["draft", "pending_approval", "approved", "cancelled"];
const SECTION_STEP: Record<SectionKey, JourneyKey> = {
  request: "request",
  quotations: "quotations",
  approvals: "approval",
  order: "order",
  delivery: "delivery",
  documents: "delivery",
  payments: "payment",
  rating: "done",
};

/** One page per purchase (owner, 10-12-2026): the journey across the top,
 *  whose turn it is, then the purchase's story in order. */
export function PurchaseFile({ data, now }: { data: PurchaseFileData; now: string }) {
  const { req, po, schedule, payments, documents, evaluation, previous, plans, termChoices, inventory, vendors, currency, me, timeZone, roles } = data;
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [busy, start] = useTransition();
  const [dialog, setDialog] = useState<"edit" | "withdraw" | "po_change" | "po_cancel" | null>(null);
  const run = (task: () => Promise<Notice>) => start(async () => setNotice(await task()));
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const day = (ts: string | null) => (ts ? formatDate(ts, timeZone) : "");
  const short = (ts: string | null) => day(ts).slice(0, 5);
  const money = (n: number) => `${currency} ${formatAmount(n)}`;

  // ── Facts the rules need ──
  const mine = req.requesterId === me;
  const chosen = req.quotations.find((q) => q.id === req.chosenQuotationId) ?? null;
  const live = req.quotations.filter((q) => q.status === "received").length;
  const latestRound = Math.max(0, ...req.steps.map((s) => s.round));
  const roundSteps = req.steps.filter((s) => s.round === latestRound);
  const needDone = roundSteps.find((s) => s.stage === "need" && s.status === "approved");
  const spendSteps = roundSteps.filter((s) => s.stage === "spend");
  const hasDraftReceipt = po?.receipts.some((r) => r.status === "draft") ?? false;
  const toStock = po?.issueLines.reduce((n, l) => n + l.awaitingInventory, 0) ?? 0;
  const toIssue = po?.issueLines.reduce((n, l) => n + Math.max(0, l.stocked - l.issued), 0) ?? 0;
  const toReceive = po?.lines.some((l) => l.receivedQuantity < l.quantity) ?? false;
  const serviceCheck = po?.serviceChecks[0]?.status ?? req.serviceChecks[0]?.status ?? null;
  const docsPending = documents.filter((d) => d.status === "pending").length;
  const withVendor = po !== null && !NOT_SENT.includes(po.status);
  const partsToAsk = roles.isPm && withVendor ? schedule.filter((p) => isDue(p, data.todayIso) && leftToRequest(p) > 0).length : 0;
  const myPayments = payments.filter((p) => p.myApprovalId);
  const toPay = roles.isAccounts ? payments.filter((p) => p.status === "approved" || p.status === "part_paid") : [];
  const rateDue = roles.canAct && req.status === "completed" && !evaluation && po !== null && po.status !== "cancelled" && req.requesterId !== me;
  const rejectedStage = req.steps.find((s) => s.status === "rejected")?.stage;
  const stoppedAt: JourneyKey | undefined =
    req.status === "rejected" || req.status === "cancelled"
      ? rejectedStage === "spend" || (rejectedStage === undefined && spendSteps.length > 0)
        ? "approval"
        : rejectedStage === "selection" || (rejectedStage === undefined && (live > 0 || needDone))
          ? "quotations"
          : "request"
      : undefined;
  const paidParts = schedule.filter((p) => p.paid >= p.amount && p.amount > 0).length;

  const journeyInput = { status: req.status, poStatus: po?.status === "cancelled" ? null : (po?.status ?? req.purchaseOrder?.status ?? null), kind: req.kind, urgent: req.urgent, showPayments: roles.showPayments, stoppedAt };
  const at = journeyAt(journeyInput);
  const steps = purchaseJourney({
    ...journeyInput,
    notes: {
      request:
        req.status === "draft"
          ? "Draft, not sent"
          : req.status === "returned"
            ? "Sent back to the requester"
            : needDone?.decidedAt
              ? `HOD approved ${short(needDone.decidedAt)}`
              : req.status === "submitted"
                ? `With ${req.currentStep ?? "the HOD"}`
                : "",
      quotations: req.urgent
        ? chosen
          ? `${chosen.vendorName}, chosen by the Manager`
          : "Chosen by the Manager"
        : chosen
          ? `${live} received · ${chosen.vendorName} selected ${short(req.chosenAt)}`
          : live
            ? `${live} received`
            : "",
      approval: spendSteps.map((s) => `${s.label}${s.status === "approved" ? " ✓" : s.status === "pending" ? " (now)" : ""}`).join(" · "),
      order: po ? `${po.code} · ${PO_STATUS_LABEL[po.status]}` : req.status === "approved" ? "Purchase order to write" : "",
      delivery:
        po && withVendor
          ? req.kind === "service"
            ? serviceCheck === "done" || po.status === "received"
              ? "Work accepted"
              : serviceCheck === "waiting"
                ? "Requester checking the work"
                : "With the vendor"
            : hasDraftReceipt
              ? "Delivery recorded · to mark received"
              : po.status === "received" || po.status === "closed"
                ? toIssue > 0 || toStock > 0
                  ? "Received · to issue"
                  : "Received"
                : po.status === "part_received"
                ? "Part received"
                : po.expectedOn || po.deliverBy
                  ? `Expected by ${short(po.expectedOn ?? po.deliverBy)}`
                  : "With the vendor"
          : "",
      payment: schedule.length ? `${paidParts} of ${schedule.length} part${schedule.length === 1 ? "" : "s"} paid` : "",
      done: req.status === "completed" ? `Completed ${short(req.closedAt)}` : "",
    },
  });

  const tasks: MyTask[] = myTasks({
    status: req.status,
    mine,
    myStage: req.myStage,
    roleStep: data.roleStep,
    kind: req.kind,
    requesterName: req.requesterName,
    poStatus: po && po.status !== "cancelled" ? po.status : null,
    isPm: roles.isPm,
    canAct: roles.canAct,
    poMyApproval: Boolean(po?.myApprovalId),
    hasDraftReceipt,
    toReceive,
    toStock,
    toIssue,
    serviceCheck,
    documentsPending: docsPending,
    toRegisterMine: req.toRegister.filter((u) => u.requesterId === me).length,
    partsToAsk,
    paymentsToApprove: myPayments.length,
    paymentsToPay: toPay.length,
    rateDue,
  });

  // ── Which sections are open ──
  const first = startSection(tasks, at);
  const [open, setOpen] = useState<Set<SectionKey>>(
    () => new Set<SectionKey>([first, ...tasks.filter((t) => !WAITING_ON_VENDOR.includes(t.key)).map((t) => t.section)]),
  );
  const [showHistory, setShowHistory] = useState(false);
  const toggle = (k: SectionKey) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const goTo = (k: SectionKey) => {
    setOpen((s) => new Set(s).add(k));
    requestAnimationFrame(() => document.getElementById(`s-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const stepState = (k: SectionKey) => steps.find((s) => s.key === SECTION_STEP[k])?.state ?? "todo";

  const value = chosen ? chosen.total : req.estimatedTotal;
  const later = steps.filter((s) => s.state === "todo" && s.key !== "done");

  return (
    <div className="flex flex-col gap-4">
      <NoticeToast notice={notice} />

      {/* Header */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <nav aria-label="Breadcrumb" className="text-small text-text-3">
            <Link href="/admin/procurement/requisitions">Purchases</Link> › <span className="id text-text">{req.code}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <span className="id text-text-2">{req.code}</span>
            {po && <span className="id text-text-2">· {po.code}</span>}
            <KindChip kind={req.kind} />
            {req.urgent && <UrgentChip submittedAt={req.submittedAt} closedAt={req.closedAt} now={now} />}
            <RequisitionChip status={req.status} />
            {po && po.status !== "cancelled" && <PoChip status={po.status} />}
          </div>
          <h1 className="text-page">{req.title}</h1>
          <p className="text-small text-text-2">
            {req.departmentName} · Raised by {req.requesterName} on {day(req.createdAt)}
            {req.neededBy ? ` · Needed by ${formatDate(req.neededBy)}` : ""} ·{" "}
            <span className="font-semibold text-text tabular-nums">{money(value)}</span> {chosen ? "with tax" : "estimate"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine && isWithdrawable(req.status) && (
            <Button variant="ghost" onClick={() => setDialog("withdraw")}>
              Withdraw
            </Button>
          )}
          {roles.isPm && po && ["draft", "pending_approval", "approved", "issued", "acknowledged"].includes(po.status) && (
            <Button variant="ghost" onClick={() => setDialog("po_cancel")}>
              <X aria-hidden /> Cancel the PO
            </Button>
          )}
          {po && (roles.procurementDesk || roles.canAct) && (
            <Button variant="secondary" asChild>
              <a href={`/print/purchase-orders/${po.id}/pdf`}>
                <Download aria-hidden /> PO PDF
              </a>
            </Button>
          )}
        </div>
      </div>

      <JourneyBar steps={steps} />

      {/* Next step */}
      <NextStepPanel
        tasks={tasks}
        waitingText={whoIsNext({
          status: req.status,
          poStatus: po && po.status !== "cancelled" ? po.status : null,
          kind: req.kind,
          urgent: req.urgent,
          currentStep: req.currentStep,
          requesterName: req.requesterName,
          hasDraftReceipt,
          toStock,
          toIssue,
          serviceCheck,
          documentsPending: docsPending,
          expectedOn: po?.expectedOn || po?.deliverBy ? formatDate((po.expectedOn ?? po.deliverBy)!) : null,
        })}
        since={["submitted", "selection_pending", "spend_pending", "need_approved", "approved"].includes(req.status) ? day(req.waitingSince) : null}
        goTo={goTo}
        render={(task) => (
          <TaskBody
            task={task}
            data={data}
            busy={busy}
            chosenText={chosen ? `${chosen.vendorName} · ${money(chosen.total)} with tax${req.chosenReason ? ` · “${req.chosenReason}”` : ""}` : null}
            onDecide={(decision, remarks) => run(() => decideApproval(req.myApprovalId!, decision, remarks))}
            onPoDecide={(decision, remarks) => run(() => decidePurchaseOrder(po!.myApprovalId!, decision, remarks))}
            onSubmit={() => run(() => submitRequisition(req.id))}
            onEdit={() => setDialog("edit")}
            onWithdraw={() => setDialog("withdraw")}
            onGeneratePo={() =>
              start(async () => {
                const r = await createPurchaseOrder(req.id);
                setNotice(r);
                if (!r.error) goTo("order");
              })
            }
            onPoSubmit={() => run(() => submitPurchaseOrder(po!.id))}
            onPoChange={() => setDialog("po_change")}
            onPoSend={(to) => run(() => issuePurchaseOrder(po!.id, to))}
            goTo={goTo}
            expiredChosen={Boolean(chosen && quoteExpired(chosen.validUntil, data.todayIso))}
            payments={{ mine: myPayments.map((p) => ({ id: p.id, code: p.code, label: `${p.partLabel} · ${money(p.amount)}` })), toPay: toPay.map((p) => ({ id: p.id, code: p.code, label: `${p.partLabel} · ${money(p.amount - p.paid)}` })) }}
          />
        )}
      />

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-2.5">
          {/* Request */}
          <Section k="request" title="Request" state={stepState("request")} open={open.has("request")} onToggle={toggle} summary={`${req.items.length} item${req.items.length === 1 ? "" : "s"} · estimate ${money(req.estimatedTotal)}${needDone?.decidedByName ? ` · approved by ${needDone.decidedByName}` : ""}`}>
            <DrawerFacts
              items={[
                { label: "Department", value: req.departmentName },
                { label: "Raised by", value: `${req.requesterName}, ${when(req.createdAt)}` },
                { label: "Needed by", value: req.neededBy ? formatDate(req.neededBy) : "—" },
                { label: "Why", value: req.justification ?? "—" },
                ...(req.urgent
                  ? [
                      { label: "Urgent because", value: [req.urgentBasis ? URGENT_BASIS_LABEL[req.urgentBasis] : null, req.urgentImpact].filter(Boolean).join(": ") },
                      ...(req.submittedAt ? [{ label: "Urgent clock", value: urgentClock(req.submittedAt, req.closedAt, new Date(now)).text }] : []),
                    ]
                  : []),
                ...(req.closedReason ? [{ label: req.status === "rejected" ? "Rejected because" : "Withdrawn because", value: req.closedReason }] : []),
              ]}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-cell">
                <thead className="text-left text-xs text-text-3">
                  <tr>
                    <th className="pb-1 font-normal">Item</th>
                    <th className="pb-1 font-normal">Kind</th>
                    <th className="pb-1 text-right font-normal">Qty</th>
                    <th className="pb-1 text-right font-normal">Est. each ({currency})</th>
                  </tr>
                </thead>
                <tbody>
                  {req.items.map((i) => (
                    <tr key={i.id} className="border-t border-border align-top">
                      <td className="py-1.5 pr-2">
                        {i.description}
                        {i.specs && <span className="block text-small text-text-3">{i.specs}</span>}
                      </td>
                      <td className="py-1.5 pr-2 text-text-2">{ITEM_TYPE_LABEL[i.itemType]}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {i.quantity} {i.unit}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{i.estUnitCost ? formatAmount(i.estUnitCost) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {/* Quotations */}
          {(live > 0 || ["need_approved", "selection_pending", "spend_pending", "approved", "ordered", "completed"].includes(req.status)) && (
            <Section
              k="quotations"
              title={req.urgent ? "Vendor" : "Quotations"}
              state={stepState("quotations")}
              open={open.has("quotations")}
              onToggle={toggle}
              summary={chosen ? `${live} received · ${chosen.vendorName} selected (${money(chosen.total)})` : `${live} received`}
            >
              <QuotationsSection
                key={req.id}
                req={req}
                vendors={vendors}
                canHandle={roles.canAct}
                isPm={roles.isPm}
                canSelect={req.myStage === "selection"}
                currency={currency}
                onNotice={setNotice}
              />
            </Section>
          )}

          {/* Approvals */}
          {req.steps.length > 0 && (
            <Section
              k="approvals"
              title="Approvals"
              state={stepState("approvals")}
              open={open.has("approvals")}
              onToggle={toggle}
              summary={roundSteps.filter((s) => s.decidedAt).map((s) => `${s.label} ${short(s.decidedAt)}`).join(" · ") || "Not decided yet"}
            >
              <Steps steps={roundSteps} when={when} />
              {req.steps.some((s) => s.round !== latestRound) && (
                <details className="text-small">
                  <summary className="cursor-pointer text-text-2">Earlier rounds ({new Set(req.steps.filter((s) => s.round !== latestRound).map((s) => s.round)).size})</summary>
                  <div className="mt-2">
                    <Steps steps={req.steps.filter((s) => s.round !== latestRound)} when={when} />
                  </div>
                </details>
              )}
            </Section>
          )}

          {/* Purchase order */}
          {po && (
            <Section k="order" title="Purchase order" state={stepState("order")} open={open.has("order")} onToggle={toggle} summary={`${po.code} · ${PO_STATUS_LABEL[po.status]} · ${money(po.total)}`}>
              <DrawerFacts
                items={[
                  { label: "Vendor", value: [po.vendorName, po.vendor.contactPerson, po.vendor.phone, po.vendor.email].filter(Boolean).join(" · ") },
                  { label: "Quotation", value: po.quotationCode },
                  { label: "Deliver to", value: po.deliveryAddress ?? "Not set" },
                  { label: "Deliver by", value: po.deliverBy ? formatDate(po.deliverBy) : "—" },
                  ...(po.issuedAt ? [{ label: "Sent to the vendor", value: `${when(po.issuedAt)} by ${po.issuedByName ?? "—"} · to ${po.sentTo ?? "—"}` }] : []),
                  ...(po.acknowledgedOn ? [{ label: "Acknowledged", value: `${formatDate(po.acknowledgedOn)}${po.acknowledgementRef ? ` · ref ${po.acknowledgementRef}` : ""}` }] : []),
                  ...(po.cancelledReason ? [{ label: "Cancelled because", value: po.cancelledReason }] : []),
                ]}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-cell">
                  <thead className="text-left text-xs text-text-3">
                    <tr>
                      <th className="pb-1 font-normal">Item</th>
                      <th className="pb-1 text-right font-normal">Qty</th>
                      <th className="pb-1 text-right font-normal">Each</th>
                      <th className="pb-1 text-right font-normal">Amount ({currency})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {po.lines.map((l) => (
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
                      <td colSpan={3} className="py-1.5 text-right text-text-2">
                        Before tax · tax
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {formatAmount(po.subtotal)} · {formatAmount(po.tax)}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={3} className="py-1.5 text-right font-semibold">
                        Total
                      </td>
                      <td className="py-1.5 text-right font-semibold tabular-nums">{formatAmount(po.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Sub title="Delivery and payment terms">
                <PoTerms key={po.id} po={po} schedule={schedule} canChange={roles.isPm && po.status === "draft"} choices={termChoices} onNotice={setNotice} />
              </Sub>
              <Sub title="Terms and conditions">
                <p className="text-small whitespace-pre-line text-text-2">{po.terms ?? "None set."}</p>
                {po.notes && <p className="text-small whitespace-pre-line text-text-2">Notes: {po.notes}</p>}
              </Sub>
              {po.approvals.length > 0 && (
                <Sub title="Accounts approval">
                  <ul className="flex flex-col gap-1.5 text-cell">
                    {po.approvals.map((a) => (
                      <li key={a.id}>
                        <span className="font-medium">{a.label}</span> · {a.decidedAt ? `${a.status === "approved" ? "approved" : a.status === "sent_back" ? "sent back" : a.status} by ${a.decidedByName ?? "—"}, ${when(a.decidedAt)}` : "waiting"}
                        {a.remarks ? <span className="text-text-2">: “{a.remarks}”</span> : null}
                      </li>
                    ))}
                  </ul>
                </Sub>
              )}
            </Section>
          )}

          {/* Delivery (or the work) */}
          {(withVendor || req.issues.length > 0 || req.toRegister.length > 0) && (
            <Section
              k="delivery"
              title={req.kind === "service" ? "The work" : "Delivery and inventory"}
              state={stepState("delivery")}
              open={open.has("delivery")}
              onToggle={toggle}
              summary={steps.find((s) => s.key === "delivery")?.note || "With the vendor"}
            >
              {mine && po && req.serviceChecks[0]?.status === "waiting" && (
                <CheckWork key={req.serviceChecks[0].id} checkId={req.serviceChecks[0].id} poId={po.id} photos={req.servicePhotos} where={null} />
              )}
              {po && withVendor && (
                <Sub title="From the vendor">
                  <VendorUpdates key={po.id} po={po} canAct={roles.canAct} timeZone={timeZone} onNotice={setNotice} />
                </Sub>
              )}
              {po && withVendor && req.kind === "service" && (
                <Sub title="The work">
                  <ServiceSection key={po.id} po={po} canAct={roles.canAct} timeZone={timeZone} onNotice={setNotice} />
                </Sub>
              )}
              {po && withVendor && req.kind === "goods" && (
                <Sub title="Goods received">
                  <ReceiptsSection key={po.id} po={po} documents={documents} access={{ canRecord: roles.canAct }} inventory={inventory} sparesOn={roles.sparesOn} today={data.today} timeZone={timeZone} onNotice={setNotice} />
                </Sub>
              )}
              {po && req.kind === "goods" && po.issueLines.some((l) => l.stocked > 0 || l.awaitingInventory > 0) && (
                <Sub title="Issued to the requester">
                  <IssueSection key={`${po.id}-${po.issues.length}`} po={po} canIssue={roles.canAct} timeZone={timeZone} onNotice={setNotice} />
                </Sub>
              )}
              {!po && req.issues.length > 0 && (
                <Sub title="Issued to the requester">
                  <ul className="flex flex-col gap-1.5 text-cell">
                    {req.issues.map((i) => (
                      <li key={i.id}>
                        <span className="id">{i.code}</span> · {when(i.issuedAt)}
                        <span className="block text-small text-text-2">{i.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}`).join(", ")}</span>
                      </li>
                    ))}
                  </ul>
                </Sub>
              )}
              {req.toRegister.length > 0 && (
                <p className="text-cell">
                  {req.toRegister.length === 1 ? "1 asset was issued and isn't on the asset list yet." : `${req.toRegister.length} assets were issued and aren't on the asset list yet.`}{" "}
                  <Link href="/admin/procurement/assets-to-register">{mine ? "Register" : "See them"}</Link>
                </p>
              )}
            </Section>
          )}

          {/* Documents */}
          {documents.length > 0 && (
            <Section k="documents" title="Documents from the vendor" state={stepState("documents")} open={open.has("documents")} onToggle={toggle} summary={documentsText(documents)}>
              {roles.canAct || roles.procurementDesk ? (
                <DocumentsSection
                  key={po?.id ?? req.id}
                  documents={documents}
                  canConfirm={roles.canAct}
                  isPm={roles.isPm}
                  open={req.status === "ordered" && po?.status !== "cancelled"}
                  timeZone={timeZone}
                  onNotice={setNotice}
                />
              ) : (
                <ul className="flex flex-col gap-1 text-cell">
                  {documents.map((d) => (
                    <li key={d.id}>
                      {d.label} <span className="text-text-3">· {DOCUMENT_STATUS_LABEL[d.status]}</span>
                      {d.status === "waived" && d.note ? <span className="block text-small text-text-2">“{d.note}”</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {/* Payments */}
          {po && roles.showPayments && (
            <Section
              k="payments"
              title="Payments"
              state={stepState("payments")}
              open={open.has("payments")}
              onToggle={toggle}
              summary={`${money(payments.reduce((n, p) => n + p.paid, 0))} of ${money(po.total)} paid`}
            >
              <PaymentSection key={po.id} po={po} schedule={schedule} payments={payments} plans={plans} isPm={roles.isPm} currency={currency} today={data.todayIso} onNotice={setNotice} />
              {payments.length > 0 && (
                <p className="text-small text-text-2">
                  To approve or record a payment, open it:{" "}
                  {payments.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 ? ", " : ""}
                      <Link href={`/admin/procurement/payments?open=${p.id}`} className="id">
                        {p.code}
                      </Link>
                    </span>
                  ))}
                </p>
              )}
            </Section>
          )}

          {/* Vendor rating */}
          {po && po.status !== "cancelled" && (req.status === "completed" || evaluation) && (roles.canAct || roles.procurementDesk) && (
            <Section k="rating" title="Vendor rating" state={evaluation ? "done" : "current"} open={open.has("rating")} onToggle={toggle} summary={evaluation ? "Rated" : "Not rated yet"}>
              <EvaluationSection
                key={po.id}
                po={po}
                evaluation={evaluation}
                documents={documents}
                previous={previous}
                canEvaluate={roles.canAct && req.requesterId !== me}
                isPm={roles.isPm}
                timeZone={timeZone}
                onNotice={setNotice}
              />
            </Section>
          )}

          {/* What comes later */}
          {later.map((s) => (
            <div key={s.key} className="flex items-center gap-3 rounded-md border border-dashed border-border px-4 py-3 text-text-3">
              <span className="w-36 flex-none font-semibold text-text-2">{s.label}</span>
              <span className="text-small">{LATER_TEXT[s.key](req.kind)}</span>
            </div>
          ))}

          {showHistory && (
            <section id="s-history" className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
              <h2 className="text-card-title">History ({req.events.length})</h2>
              <History events={req.events} when={when} currency={currency} />
            </section>
          )}
        </div>

        {/* Facts column */}
        <aside className="flex flex-[1_1_300px] flex-col gap-3.5">
          <section className="flex flex-col gap-2.5 rounded-md border border-border bg-surface p-4">
            <h2 className="text-[14px] font-semibold">At a glance</h2>
            <Facts
              rows={[
                [chosen ? "Value with tax" : "Estimate", money(value)],
                ...(chosen ? ([["Vendor", chosen.vendorName]] as [string, string][]) : []),
                ...(po ? ([["Purchase order", po.code]] as [string, string][]) : []),
                ...(po?.deliverBy ? ([["Deliver by", formatDate(po.deliverBy)]] as [string, string][]) : []),
                ...(po && roles.showPayments ? ([["Paid", money(payments.reduce((n, p) => n + p.paid, 0))]] as [string, string][]) : []),
                ["Department", req.departmentName],
                ["Requester", req.requesterName],
                ["Route", req.urgent ? "Urgent" : "Standard"],
              ]}
            />
          </section>
          {po && (roles.canAct || roles.procurementDesk) && (
            <section className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
              <h2 className="text-[14px] font-semibold">Files on the order</h2>
              <ProcurementFilesPanel table="purchase_orders" recordId={po.id} files={po.files} kinds={["acknowledgement", "other"]} canAdd={roles.canAct} />
            </section>
          )}
          <section className="flex flex-col gap-2 rounded-md border border-border bg-surface p-4">
            <h2 className="text-[14px] font-semibold">Latest history</h2>
            {req.events.length === 0 ? (
              <p className="text-small text-text-3">Nothing recorded yet.</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {[...req.events]
                  .reverse()
                  .slice(0, 5)
                  .map((e) => (
                    <li key={e.id} className="text-[12.5px] leading-[18px]">
                      <span className="block">{e.summary}</span>
                      <span className="block text-text-3">
                        {when(e.at)}
                        {e.actorName ? ` · ${e.actorName}` : ""}
                      </span>
                    </li>
                  ))}
              </ol>
            )}
            {req.events.length > 5 && (
              <button
                type="button"
                className="self-start text-small text-primary-ink underline-offset-2 hover:underline"
                onClick={() => {
                  setShowHistory(true);
                  requestAnimationFrame(() => document.getElementById("s-history")?.scrollIntoView({ behavior: "smooth" }));
                }}
              >
                All history ({req.events.length})
              </button>
            )}
          </section>
        </aside>
      </div>

      {dialog === "edit" && (
        <RequisitionDialog editing={req} currency={currency} onClose={() => setDialog(null)} onDone={(message) => { setDialog(null); setNotice({ error: null, success: message }); }} />
      )}
      {dialog === "withdraw" && (
        <DecideDialog
          decision="withdraw"
          code={req.code}
          onClose={() => setDialog(null)}
          onDecide={(reason) =>
            start(async () => {
              const r = await withdrawRequisition(req.id, reason);
              setNotice(r);
              if (!r.error) setDialog(null);
            })
          }
          pending={busy}
        />
      )}
      {dialog === "po_change" && po && (
        <ChangeDialog
          po={po}
          pending={busy}
          onClose={() => setDialog(null)}
          onSave={(v) =>
            start(async () => {
              const r = await updatePurchaseOrder({ id: po.id, ...v });
              setNotice(r);
              if (!r.error) setDialog(null);
            })
          }
        />
      )}
      {dialog === "po_cancel" && po && (
        <SimpleDialog
          title={`Cancel ${po.code}?`}
          description="Only before anything is received or paid. The request goes back to approved, so a new purchase order can be generated."
          fields={[{ key: "why", label: "Why?", initial: "", required: true, multiline: true }]}
          button="Cancel the purchase order"
          destructive
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) =>
            start(async () => {
              const r = await cancelPurchaseOrder(po.id, v.why);
              setNotice(r);
              if (!r.error) setDialog(null);
            })
          }
        />
      )}
    </div>
  );
}

const LATER_TEXT: Record<JourneyKey, (kind: "goods" | "service") => string> = {
  request: () => "",
  quotations: () => "The Procurement Executive collects quotations; the HOD selects one.",
  approval: () => "The Procurement Manager, the Dean and, above ₹1,00,000, the Director approve.",
  order: () => "The Manager writes the purchase order; Accounts approves it before it goes to the vendor.",
  delivery: (k) => (k === "service" ? "The vendor does the work; the requester checks it." : "Received against the order, added to the inventory and issued to the requester."),
  payment: () => "Asked for by the Manager when due; the Dean and Director approve; Accounts pays.",
  done: () => "",
};

// ── Next step ────────────────────────────────────────────────────────────

function NextStepPanel({
  tasks,
  waitingText,
  since,
  goTo,
  render,
}: {
  tasks: MyTask[];
  waitingText: string;
  since: string | null;
  goTo: (k: SectionKey) => void;
  render: (task: MyTask) => ReactNode;
}) {
  const now = tasks.find((t) => !WAITING_ON_VENDOR.includes(t.key));
  if (!now) {
    return (
      <section aria-label="Next step" className="overflow-hidden rounded-md border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-sunken px-4 py-2.5">
          <span className="font-semibold text-text">{waitingText}</span>
          {since && <span className="text-small text-text-2">Since {since}</span>}
        </div>
        {tasks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-small">
            {tasks.map((t) => (
              <Button key={t.key} variant="secondary" size="sm" onClick={() => goTo(t.section)}>
                {t.title} <ArrowRight aria-hidden />
              </Button>
            ))}
          </div>
        )}
      </section>
    );
  }
  const rest = tasks.filter((t) => t !== now);
  return (
    <section aria-label="Next step" className="overflow-hidden rounded-md border-[1.5px] border-primary bg-surface">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-primary-weak px-4 py-2.5">
        <span className="font-semibold text-primary-ink">{now.title}</span>
      </div>
      <div className="flex flex-col gap-3 px-4 py-3.5">
        {render(now)}
        {rest.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-small">
            <span className="text-text-3">Also for you:</span>
            {rest.map((t) => (
              <Button key={t.key} variant="ghost" size="sm" onClick={() => goTo(t.section)}>
                {t.title} <ArrowRight aria-hidden />
              </Button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

type Decision = "approve" | "send_back" | "reject";

function TaskBody({
  task,
  data,
  busy,
  chosenText,
  expiredChosen,
  payments,
  onDecide,
  onPoDecide,
  onSubmit,
  onEdit,
  onWithdraw,
  onGeneratePo,
  onPoSubmit,
  onPoChange,
  onPoSend,
  goTo,
}: {
  task: MyTask;
  data: PurchaseFileData;
  busy: boolean;
  chosenText: string | null;
  expiredChosen: boolean;
  payments: { mine: { id: string; code: string; label: string }[]; toPay: { id: string; code: string; label: string }[] };
  onDecide: (d: Decision, remarks: string) => void;
  onPoDecide: (d: "approve" | "send_back", remarks: string) => void;
  onSubmit: () => void;
  onEdit: () => void;
  onWithdraw: () => void;
  onGeneratePo: () => void;
  onPoSubmit: () => void;
  onPoChange: () => void;
  onPoSend: (to: string) => void;
  goTo: (k: SectionKey) => void;
}) {
  const { req, po } = data;
  switch (task.key) {
    case "decide_need":
      return (
        <Decide
          busy={busy}
          intro={`${req.requesterName} asks for ${req.items.length} item${req.items.length === 1 ? "" : "s"}${req.justification ? `: “${req.justification}”` : "."}`}
          sendBackLabel={`Send back to ${req.requesterName}`}
          sendBackHint={sendBackText("need", req.urgent)}
          onDecide={onDecide}
        />
      );
    case "decide_spend":
      return (
        <Decide busy={busy} intro={chosenText ? `Selected: ${chosenText}` : "Check the selected quotation below."} sendBackLabel="Send back" sendBackHint={sendBackText("spend", req.urgent)} onDecide={onDecide} />
      );
    case "select":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-cell text-text-2">Compare the quotations below and select one, with your reason. Or ask the Procurement Executive for more.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => goTo("quotations")}>
              Compare and select <ArrowRight aria-hidden />
            </Button>
          </div>
          <Decide busy={busy} noApprove sendBackLabel="Ask for more quotations" sendBackHint="Say what's missing." onDecide={onDecide} />
        </div>
      );
    case "send_draft":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-[1_1_320px] text-cell text-text-2">Nothing moves until it is sent. It goes to your HOD first.</p>
          <Button disabled={busy} onClick={onSubmit}>
            <Send aria-hidden /> Send for approval
          </Button>
          <Button variant="secondary" onClick={onEdit}>
            <Pencil aria-hidden /> Change
          </Button>
          <Button variant="ghost" onClick={onWithdraw}>
            Withdraw
          </Button>
        </div>
      );
    case "po_generate":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-[1_1_320px] text-cell text-text-2">
            From the selected quotation. You then set delivery, terms, the documents and the payment schedule; Accounts approves it next.
            {expiredChosen && <span className="block font-medium text-warning-ink">The selected quotation has expired. Check the vendor still holds the price.</span>}
          </p>
          <Button disabled={busy} onClick={onGeneratePo}>
            <FileText aria-hidden /> Generate the purchase order
          </Button>
        </div>
      );
    case "po_submit":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-[1_1_320px] text-cell text-text-2">Items and prices come from the quotation. Check the delivery, terms and payment schedule below, then send it.</p>
          <Button disabled={busy} onClick={onPoSubmit}>
            <Send aria-hidden /> Send to Accounts
          </Button>
          <Button variant="secondary" onClick={onPoChange}>
            <Pencil aria-hidden /> Change
          </Button>
          <Button variant="ghost" onClick={() => goTo("order")}>
            See the order <ArrowRight aria-hidden />
          </Button>
        </div>
      );
    case "po_approve":
      return po ? (
        <PoDecide
          busy={busy}
          intro={`${po.code} · ${po.vendorName} · ${data.currency} ${formatAmount(po.total)}. Approving fixes its payment schedule.`}
          pdf={`/print/purchase-orders/${po.id}/pdf`}
          onDecide={onPoDecide}
        />
      ) : null;
    case "po_send":
      return po ? <SendPo busy={busy} initial={po.vendor.email ?? ""} pdf={`/print/purchase-orders/${po.id}/pdf`} onSend={onPoSend} /> : null;
    case "check_work":
      return <p className="text-cell text-text-2">Answer below: Work done or Not satisfactory.</p>;
    case "register":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-[1_1_320px] text-cell text-text-2">Say where each one is, with its serial number and details. It then joins the asset list.</p>
          <Button asChild>
            <Link href="/admin/procurement/assets-to-register">Register</Link>
          </Button>
        </div>
      );
    case "approve_payment":
    case "pay":
      return (
        <div className="flex flex-wrap items-center gap-2">
          {(task.key === "approve_payment" ? payments.mine : payments.toPay).map((p) => (
            <Button key={p.id} asChild variant="secondary">
              <Link href={`/admin/procurement/payments?open=${p.id}`}>
                <span className="id">{p.code}</span> {p.label} <ArrowRight aria-hidden />
              </Link>
            </Button>
          ))}
        </div>
      );
    default:
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => goTo(task.section)}>
            {GO_LABEL[task.section]} <ArrowRight aria-hidden />
          </Button>
        </div>
      );
  }
}

const GO_LABEL: Record<SectionKey, string> = {
  request: "See the request",
  quotations: "Go to the quotations",
  approvals: "See the approvals",
  order: "Go to the purchase order",
  delivery: "Go to the delivery",
  documents: "Go to the documents",
  payments: "Go to the payments",
  rating: "Rate the vendor",
};

function Decide({
  busy,
  intro,
  sendBackLabel,
  sendBackHint,
  noApprove = false,
  onDecide,
}: {
  busy: boolean;
  intro?: string;
  sendBackLabel: string;
  sendBackHint: string;
  noApprove?: boolean;
  onDecide: (d: Decision, remarks: string) => void;
}) {
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState<Decision | null>(null);
  const needs = (d: Decision) => d !== "approve" && !remarks.trim();
  const go = (d: Decision) => {
    setTried(d);
    if (!needs(d)) onDecide(d, remarks);
  };
  return (
    <div className="flex flex-wrap gap-4">
      {intro && <p className="flex-[1_1_320px] text-cell text-text-2">{intro}</p>}
      <div className="flex flex-[1_1_340px] flex-col gap-2">
        <label htmlFor="decide-remarks" className="text-[13px] font-medium">
          Remarks <span className="font-normal text-text-3">(needed to {noApprove ? "ask for more or reject" : "send back or reject"})</span>
        </label>
        <textarea
          id="decide-remarks"
          rows={2}
          maxLength={1000}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          aria-invalid={tried && needs(tried) ? true : undefined}
          aria-describedby="decide-hint"
          className={cn(inputClass, "h-auto min-h-16 py-2")}
        />
        <p id="decide-hint" className={cn("text-xs", tried && needs(tried) ? "font-medium text-danger" : "text-text-3")}>
          {tried && needs(tried) ? "Say why, so they know what to change." : sendBackHint}
        </p>
        <div className="flex flex-wrap gap-2">
          {!noApprove && (
            <Button loading={busy && tried === "approve"} disabled={busy} onClick={() => go("approve")}>
              <Check aria-hidden /> Approve
            </Button>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => go("send_back")}>
            <Undo2 aria-hidden /> {sendBackLabel}
          </Button>
          <Button variant="ghost" className="ml-auto text-danger" disabled={busy} onClick={() => go("reject")}>
            <X aria-hidden /> Reject
          </Button>
        </div>
      </div>
    </div>
  );
}

function PoDecide({ busy, intro, pdf, onDecide }: { busy: boolean; intro: string; pdf: string; onDecide: (d: "approve" | "send_back", remarks: string) => void }) {
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <div className="flex flex-wrap gap-4">
      <p className="flex-[1_1_320px] text-cell text-text-2">{intro}</p>
      <div className="flex flex-[1_1_340px] flex-col gap-2">
        <label htmlFor="po-remarks" className="text-[13px] font-medium">
          Remarks <span className="font-normal text-text-3">(needed to send back)</span>
        </label>
        <textarea id="po-remarks" rows={2} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} aria-invalid={tried && !remarks.trim() ? true : undefined} className={cn(inputClass, "h-auto min-h-16 py-2")} />
        {tried && !remarks.trim() && <p className="text-xs font-medium text-danger">Say what should change.</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onDecide("approve", remarks)}>
            <Check aria-hidden /> Approve
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setTried(true);
              if (remarks.trim()) onDecide("send_back", remarks);
            }}
          >
            <Undo2 aria-hidden /> Send back to the Manager
          </Button>
          <Button variant="ghost" asChild>
            <a href={pdf}>
              <Download aria-hidden /> PDF
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}

function SendPo({ busy, initial, pdf, onSend }: { busy: boolean; initial: string; pdf: string; onSend: (to: string) => void }) {
  const [to, setTo] = useState(initial);
  const [tried, setTried] = useState(false);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <p className="flex-[1_1_320px] text-cell text-text-2">
        Accounts has approved it. Download the PDF and email it to the vendor, then record who it went to. The requester and the copy recipients are told.
      </p>
      <div className="flex flex-[1_1_260px] flex-col gap-1.5">
        <label htmlFor="po-sent-to" className="text-[13px] font-medium">
          Sent to
        </label>
        <input id="po-sent-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="The vendor's email" aria-invalid={tried && !to.trim() ? true : undefined} className={inputClass} />
        {tried && !to.trim() && <p className="text-xs font-medium text-danger">Say who it was sent to.</p>}
      </div>
      <Button variant="secondary" asChild>
        <a href={pdf}>
          <Download aria-hidden /> Download the PDF
        </a>
      </Button>
      <Button
        disabled={busy}
        onClick={() => {
          setTried(true);
          if (to.trim()) onSend(to.trim());
        }}
      >
        <Send aria-hidden /> Mark as sent
      </Button>
    </div>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────

function Section({
  k,
  title,
  state,
  open,
  onToggle,
  summary,
  children,
}: {
  k: SectionKey;
  title: string;
  state: "done" | "current" | "todo" | "stopped";
  open: boolean;
  onToggle: (k: SectionKey) => void;
  summary: string;
  children: ReactNode;
}) {
  return (
    <section id={`s-${k}`} aria-labelledby={`s-${k}-title`} className="scroll-mt-4 rounded-md border border-border bg-surface">
      <h2 id={`s-${k}-title`} className="m-0">
        <button type="button" aria-expanded={open} aria-controls={`s-${k}-body`} onClick={() => onToggle(k)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
          {state === "done" ? (
            <Check aria-label="Done" className="size-4 flex-none text-success" strokeWidth={2.5} />
          ) : (
            <span aria-hidden className={cn("size-2 flex-none rounded-full", state === "current" ? "bg-primary" : state === "stopped" ? "bg-danger" : "bg-border-strong")} />
          )}
          <span className="w-40 flex-none text-[15px] font-semibold max-sm:w-auto">{title}</span>
          <span className={cn("min-w-0 flex-1 truncate text-small text-text-2", open && "max-sm:hidden")}>{summary}</span>
          <ChevronDown aria-hidden className={cn("size-4 flex-none text-text-3 transition-transform", open && "rotate-180")} />
        </button>
      </h2>
      {open && (
        <div id={`s-${k}-body`} className="flex flex-col gap-3 border-t border-border px-4 pt-3 pb-4">
          {children}
        </div>
      )}
    </section>
  );
}

function Sub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <h3 className="text-[13.5px] font-semibold text-text">{title}</h3>
      {children}
    </div>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="flex flex-col gap-2 text-[13px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <dt className="text-text-3">{k}</dt>
          <dd className="text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function History({ events, when, currency }: { events: PurchaseFileData["req"]["events"]; when: (ts: string) => string; currency: string }) {
  return (
    <ol className="flex flex-col gap-2 border-l border-border pl-3 text-cell">
      {events.map((e) => (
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
  );
}
