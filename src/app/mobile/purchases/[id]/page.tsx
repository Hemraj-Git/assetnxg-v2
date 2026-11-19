import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck, SearchX } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader, Timeline, type TimelineStep } from "@/components/field";
import { formatDate, formatTime } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { currencySymbol, formatAmount } from "@/lib/money";
import { REQUISITION_STATUS_LABEL, STAGE_LABEL, URGENT_BASIS_LABEL, isEditable, isWithdrawable } from "@/lib/procurement";
import { loadRequisition } from "@/lib/requisitions-server";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { LiveRefresh } from "../../live-refresh";
import { PurchaseActions } from "./purchase-actions";
import { ReceiptCheck } from "./receipt-check";

export const metadata: Metadata = { title: "Purchase request" };

// One purchase request: what, why, the items, and each approval step; the
// approver decides here, the requester sends, changes or withdraws.
export default function PurchasePage({ params, searchParams }: PageProps<"/mobile/purchases/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Purchase params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Purchase({ params, searchParams }: Pick<PageProps<"/mobile/purchases/[id]">, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { ctx, supabase } = await requireField({ next: `/mobile/purchases/${id}` });
  const [r, org] = await Promise.all([
    isId(id) && ctx.modules.includes("procurement") ? loadRequisition(supabase, ctx.brand.id, id) : Promise.resolve(null),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  if (!r) {
    return (
      <>
        <ScreenHeader title="Purchase request" backHref="/mobile/purchases" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="Not found" action={<ButtonLink href="/mobile/purchases" block={false}>Back to purchase requests</ButtonLink>}>
            It may belong to another department.
          </EmptyState>
        </main>
      </>
    );
  }
  const currency = currencySymbol(org.data?.currency ?? "INR");
  const when = (ts: string) => `${formatDate(ts, ctx.timeZone)} ${formatTime(ts, ctx.timeZone)}`;
  const round = Math.max(0, ...r.steps.map((s) => s.round));
  const steps: TimelineStep[] = r.steps
    .filter((s) => s.round === round && s.status !== "cancelled")
    .map((s) => ({
      title: `${s.label} · ${STAGE_LABEL[s.stage].toLowerCase()}`,
      state: s.status === "approved" ? "done" : s.status === "pending" || s.status === "sent_back" || s.status === "rejected" ? "current" : "upcoming",
      detail: s.decidedAt
        ? `${s.status === "approved" ? "Approved" : s.status === "sent_back" ? "Sent back" : "Rejected"} by ${s.decidedByName}, ${when(s.decidedAt)}${s.remarks ? `: “${s.remarks}”` : ""}`
        : (s.routeNote ?? undefined),
    }));
  const live = r.quotations.filter((q) => q.status === "received");
  const chosen = live.find((q) => q.id === r.chosenQuotationId) ?? null;
  const done = typeof query.done === "string" ? query.done.slice(0, 200) : null;
  const mine = r.requesterId === ctx.user.id;

  return (
    <>
      <ScreenHeader kicker={r.code} title={r.title} backHref="/mobile/purchases" />
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 [&>*]:shrink-0">
        {done ? (
          <Card className="flex-row items-start gap-3 border-success-tint bg-success-tint">
            <CircleCheck className="mt-0.5 h-6 w-6 shrink-0 text-success" strokeWidth={2.25} aria-hidden />
            <p className="m-0 text-[15px] font-medium text-success">{done}</p>
          </Card>
        ) : null}

        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <IdText>{r.code}</IdText>
            <span className="flex-1" />
            <span className="rounded-md bg-sunken px-2 py-0.5 text-sm font-semibold">{REQUISITION_STATUS_LABEL[r.status]}</span>
          </div>
          <h2 className="m-0 text-lg font-bold">{r.title}</h2>
          {r.justification ? <p className="m-0 text-[17px] leading-relaxed whitespace-pre-line text-text-2">{r.justification}</p> : null}
          <p className="m-0 text-[15px] text-text-2">
            {r.departmentName} · {r.requesterName} · {when(r.createdAt)}
            {r.neededBy ? ` · needed by ${formatDate(r.neededBy)}` : ""}
          </p>
          {r.closedReason ? <p className="m-0 text-[15px] font-medium text-danger">{r.closedReason}</p> : null}
        </Card>

        <Card>
          <CardTitle aside={<span className="text-[15px] font-semibold tabular-nums">{currency} {formatAmount(r.estimatedTotal)}</span>}>Items</CardTitle>
          <ul className="m-0 flex list-none flex-col p-0">
            {r.items.map((i) => (
              <li key={i.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
                <span className="text-base font-medium">
                  {i.quantity} {i.unit} · {i.description}
                </span>
                {i.specs ? <span className="text-sm text-text-2">{i.specs}</span> : null}
                {i.estUnitCost ? (
                  <span className="text-sm text-text-2 tabular-nums">
                    {currency} {formatAmount(i.estUnitCost)} each
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>

        {r.urgent ? (
          <Card className="border-danger-tint bg-danger-tint">
            <p className="m-0 text-[15px] font-semibold text-danger-ink">Urgent{r.urgentBasis ? ` · ${URGENT_BASIS_LABEL[r.urgentBasis]}` : ""}</p>
            {r.urgentImpact ? <p className="m-0 text-[15px] text-danger-ink">{r.urgentImpact}</p> : null}
          </Card>
        ) : null}

        {chosen || live.length ? (
          <Card>
            <CardTitle>Quotations</CardTitle>
            {chosen ? (
              <>
                <p className="m-0 text-base">
                  <span className="font-semibold">{chosen.vendorName}</span> chosen · {currency} {formatAmount(chosen.total)}
                </p>
                {r.chosenReason ? <p className="m-0 text-[15px] text-text-2">{r.chosenReason}</p> : null}
              </>
            ) : (
              <p className="m-0 text-[15px] text-text-2">
                {live.length} received so far; procurement is choosing one.
              </p>
            )}
          </Card>
        ) : null}

        <Card>
          <CardTitle>Approvals</CardTitle>
          {steps.length ? <Timeline label="Approvals" steps={steps} /> : <p className="m-0 text-[15px] text-text-2">{r.status === "draft" ? "Not sent yet." : "No approval was needed."}</p>}
        </Card>

        {r.receipts.length ? (
          <Card>
            <CardTitle>What arrived</CardTitle>
            {r.receipts.map((g) => (
              <div key={g.id} className="flex flex-col gap-2 border-t border-border pt-2 first:border-t-0 first:pt-0">
                <p className="m-0 text-[15px]">
                  <IdText>{g.code}</IdText> · {formatDate(g.receivedOn)} · {g.status === "signed" ? "signed off" : "being checked"}
                </p>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {g.lines.map((l, i) => (
                    <li key={i} className="text-[15px]">
                      {l.description}: {l.accepted} {l.unit} accepted
                      {l.rejected ? `, ${l.rejected} rejected` : ""}
                      {l.condition ? <span className="block text-sm text-text-2">{l.condition}</span> : null}
                    </li>
                  ))}
                </ul>
                {g.requesterChecked ? (
                  <p className="m-0 text-sm text-text-2">
                    You checked it: {g.requesterChecked.ok ? "all as ordered" : `a problem · “${g.requesterChecked.remarks ?? ""}”`}
                  </p>
                ) : mine && g.status === "draft" ? (
                  <>
                    <p className="m-0 text-sm font-semibold text-primary-ink">Please check it against what you asked for.</p>
                    <ReceiptCheck id={g.id} code={g.code} />
                  </>
                ) : null}
              </div>
            ))}
          </Card>
        ) : null}

        <PurchaseActions
          id={r.id}
          code={r.code}
          approvalId={r.myApprovalId}
          canSend={mine && isEditable(r.status)}
          canWithdraw={mine && isWithdrawable(r.status)}
        />
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}
