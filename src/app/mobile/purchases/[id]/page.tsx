import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck, SearchX } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader, Timeline, type TimelineStep } from "@/components/field";
import { formatDate, formatTime, todayIso } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { currencySymbol, formatAmount } from "@/lib/money";
import { ITEM_TYPE_LABEL, VENDOR_UPDATE_LABEL, type VendorUpdateKind, PO_STATUS_LABEL, REQUISITION_STATUS_LABEL, STAGE_LABEL, URGENT_BASIS_LABEL, cheapestMatching, isEditable, isWithdrawable, urgentClock } from "@/lib/procurement";
import { DOCUMENT_STATUS_LABEL, documentsText } from "@/lib/payments";
import { loadRequisition } from "@/lib/requisitions-server";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { LiveRefresh } from "../../live-refresh";
import { PurchaseActions } from "./purchase-actions";
import { QuoteSelect } from "./quote-select";
import { CheckWork } from "@/components/procurement/check-work";
import { RegisterAssets } from "./register-assets";

export const metadata: Metadata = { title: "Purchase request" };

// One purchase request: what, why, the items, and each step; the approver
// decides here, the HOD selects a quotation here, the requester sends,
// changes or withdraws, and sees what has been issued to them. On a desktop
// (owner, 26-11-2026): the request on the left, the approvals and the
// buttons on the right; on a phone, one column in the same order as before.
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
  const selecting = r.myStage === "selection" && r.status === "selection_pending";
  // Assets given to the requester, for them (or an Admin) to register.
  const registering = r.toRegister.length > 0 && (mine || ctx.roles.includes("admin"));
  const [buildings, rooms] = registering
    ? await Promise.all([
        supabase.from("buildings").select("id, name").eq("organization_id", ctx.brand.id).order("name"),
        supabase.from("rooms").select("id, name, code, building_id").eq("organization_id", ctx.brand.id).order("name").limit(3000),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <>
      <ScreenHeader kicker={r.code} title={r.title} backHref="/mobile/purchases" />
      <main data-wide className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 lg:px-8 lg:py-6">
        <div className="flex flex-col gap-3.5 lg:mx-auto lg:grid lg:w-full lg:max-w-[1120px] lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 [&>*]:shrink-0">
          <div className="contents lg:flex lg:flex-col lg:gap-3.5">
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
                    <span className="text-sm text-text-3">
                      {ITEM_TYPE_LABEL[i.itemType]}
                      {i.roomName ? ` · ${i.roomName}` : ""}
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
                {r.submittedAt ? <p className="m-0 text-sm text-danger-ink">{urgentClock(r.submittedAt, r.closedAt, new Date()).text}</p> : null}
              </Card>
            ) : null}

            {chosen || live.length ? (
              <Card>
                <CardTitle>{r.urgent ? "Vendor" : "Quotations"}</CardTitle>
                {selecting ? (
                  <QuoteSelect
                    quotes={live.map((q) => ({
                      id: q.id,
                      code: q.code,
                      vendorName: q.vendorName,
                      total: q.total,
                      deliveryDays: q.deliveryDays,
                      validUntil: q.validUntil,
                      matchesSpec: q.matchesSpec,
                      vendorRating: q.vendorRating,
                      terms: q.terms,
                      lines: q.lines.map((l) => {
                        const item = r.items.find((i) => i.id === l.requisitionItemId);
                        return { description: item?.description ?? "—", quantity: item?.quantity ?? 0, unit: item?.unit ?? "", unitPrice: l.unitPrice, taxPercent: l.taxPercent };
                      }),
                      files: q.files.map((f) => ({ name: f.name, path: f.path })),
                    }))}
                    cheapest={cheapestMatching(live)}
                    currency={currency}
                    spendSteps={r.spendSteps}
                  />
                ) : chosen ? (
                  <>
                    <p className="m-0 text-base">
                      <span className="font-semibold">{chosen.vendorName}</span> selected · {currency} {formatAmount(chosen.total)}
                    </p>
                    {r.chosenReason ? <p className="m-0 text-[15px] text-text-2">{r.chosenReason}</p> : null}
                  </>
                ) : (
                  <p className="m-0 text-[15px] text-text-2">
                    {r.status === "selection_pending"
                      ? `${live.length} quotations are with the HOD to select one.`
                      : `${live.length} received so far; the Procurement Executive is collecting them.`}
                  </p>
                )}
              </Card>
            ) : null}

            {r.purchaseOrder ? (
              <Card className="max-lg:order-2">
                <CardTitle>Order</CardTitle>
                <p className="m-0 text-[15px]">
                  <IdText>{r.purchaseOrder.code}</IdText> · {PO_STATUS_LABEL[r.purchaseOrder.status]}
                </p>
                <p className="m-0 text-[15px] text-text-2">
                  {[
                    chosen ? chosen.vendorName : null,
                    r.purchaseOrder.expectedOn
                      ? `now expected ${formatDate(r.purchaseOrder.expectedOn)}`
                      : r.purchaseOrder.deliverBy
                        ? `delivery by ${formatDate(r.purchaseOrder.deliverBy)}`
                        : null,
                    r.purchaseOrder.acknowledgedOn ? `the vendor confirmed on ${formatDate(r.purchaseOrder.acknowledgedOn)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {r.purchaseOrder.latestUpdate ? (
                  <p className="m-0 text-[15px]">
                    <span className="font-medium">{VENDOR_UPDATE_LABEL[r.purchaseOrder.latestUpdate.kind as VendorUpdateKind] ?? "Update"}</span>
                    <span className="text-text-2"> · {when(r.purchaseOrder.latestUpdate.at)}</span>
                    {r.purchaseOrder.latestUpdate.note ? <span className="block text-sm text-text-2">{r.purchaseOrder.latestUpdate.note}</span> : null}
                  </p>
                ) : null}
              </Card>
            ) : null}

            {r.receipts.length ? (
              <Card className="max-lg:order-2">
                <CardTitle>What arrived</CardTitle>
                {r.receipts.map((g) => (
                  <div key={g.id} className="flex flex-col gap-2 border-t border-border pt-2 first:border-t-0 first:pt-0">
                    <p className="m-0 text-[15px]">
                      <IdText>{g.code}</IdText> · {formatDate(g.receivedOn)} · {g.status === "signed" ? "received and checked" : "being checked"}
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
                  </div>
                ))}
              </Card>
            ) : null}

            {mine && r.purchaseOrder && r.serviceChecks[0]?.status === "waiting" ? (
              <div className="max-lg:order-1">
                <CheckWork
                  checkId={r.serviceChecks[0].id}
                  poId={r.purchaseOrder.id}
                  photos={r.servicePhotos}
                  where={[...new Set(r.items.flatMap((i) => (i.roomName ? [i.roomName] : [])))].join(", ") || null}
                />
              </div>
            ) : null}

            {registering ? (
              <div className="max-lg:order-1">
                <RegisterAssets
                  units={r.toRegister}
                  today={formatDate(todayIso(ctx.timeZone))}
                  places={{
                    buildings: (buildings.data ?? []).map((b) => ({ id: b.id, name: b.name })),
                    rooms: (rooms.data ?? []).map((x) => ({ id: x.id, name: x.name, code: x.code, buildingId: x.building_id })),
                  }}
                />
              </div>
            ) : null}

            {r.documents.length ? (
              <Card className="max-lg:order-2">
                <CardTitle>Documents from the vendor</CardTitle>
                <p className="m-0 text-[15px] text-text-2">
                  {documentsText(r.documents)}
                  {r.status === "ordered" && r.documents.some((d) => d.status === "pending") ? ". The request completes once they are all in." : "."}
                </p>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {r.documents.map((d) => (
                    <li key={d.id} className="text-base">
                      {d.label} <span className="text-text-3">· {DOCUMENT_STATUS_LABEL[d.status]}</span>
                      {d.status === "waived" && d.note ? <span className="block text-sm text-text-2">“{d.note}”</span> : null}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {r.issues.length || (mine && r.status === "ordered" && r.items.some((i) => i.accepted > i.issued)) ? (
              <Card className="max-lg:order-2">
                <CardTitle>{mine ? "Given to you" : "Issued to the requester"}</CardTitle>
                {r.issues.map((i) => (
                  <p key={i.id} className="m-0 text-[15px]">
                    <IdText>{i.code}</IdText> · {when(i.issuedAt)}
                    <span className="block text-sm text-text-2">{i.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}`).join(", ")}</span>
                  </p>
                ))}
                {r.status === "ordered" && r.items.some((i) => i.accepted > i.issued) ? (
                  <p className="m-0 text-[15px] font-medium text-primary-ink">Some of it has arrived and will be issued to you by the Procurement Executive.</p>
                ) : null}
                {r.status === "completed" ? <p className="m-0 text-[15px] text-text-2">Everything has been given. This request is completed.</p> : null}
              </Card>
            ) : null}
          </div>
          <div className="contents lg:sticky lg:top-0 lg:flex lg:flex-col lg:gap-3.5">
            <Card className="max-lg:order-1">
              <CardTitle>Approvals</CardTitle>
              {steps.length ? <Timeline label="Approvals" steps={steps} /> : <p className="m-0 text-[15px] text-text-2">{r.status === "draft" ? "Not sent yet." : "No approval was needed."}</p>}
            </Card>
            {r.events.length ? (
              <Card className="max-lg:order-2">
                <CardTitle>History</CardTitle>
                <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {r.events.map((e) => (
                    <li key={e.id} className="flex flex-col">
                      <span className="text-[15px] text-text">
                        {e.summary}
                        {e.amount !== null ? <span className="text-text-2 tabular-nums"> · {currency} {formatAmount(e.amount)}</span> : null}
                      </span>
                      <span className="text-sm text-text-2">
                        {when(e.at)}
                        {e.actorName ? ` · ${e.actorName}` : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              </Card>
            ) : null}
            <div className="max-lg:order-3">
              <PurchaseActions
                id={r.id}
                code={r.code}
                approvalId={r.myApprovalId}
                stage={r.myStage}
                urgent={r.urgent}
                canSend={mine && isEditable(r.status)}
                canWithdraw={mine && isWithdrawable(r.status)}
              />
            </div>
          </div>
        </div>
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}
