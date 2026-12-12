import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Plus, ShoppingCart } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { currencySymbol, formatAmount } from "@/lib/money";
import { loadPayments } from "@/lib/payments-server";
import { REQUEST_KIND_LABEL, REQUISITION_STATUS_LABEL, urgentClock } from "@/lib/procurement";
import { loadRequisitions, type RequisitionRow } from "@/lib/requisitions-server";
import { purchaseJourney } from "@/lib/purchase-file";
import { JourneyStrip } from "@/components/procurement/journey-bar";
import { cn } from "cn";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { LiveRefresh } from "../live-refresh";

export const metadata: Metadata = { title: "Purchase requests" };

// Purchase requests on the phone (owner, 19-11-2026): HODs and staff raise
// requisitions here and approve the ones waiting for them. On a desktop the
// lists are tables (owner, 26-11-2026).
export default function PurchasesPage() {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Purchases />
    </Suspense>
  );
}

async function Purchases() {
  const { ctx, supabase, role } = await requireField({ next: "/mobile/purchases" });
  const on = role !== "Guest" && ctx.modules.includes("procurement");
  if (!on) {
    return (
      <>
        <ScreenHeader title="Purchase requests" backHref="/mobile/profile" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={ShoppingCart} title="Purchase requests aren't open here">
            This organisation doesn&apos;t take purchase requests through the app.
          </EmptyState>
        </main>
      </>
    );
  }
  const [payments, all, org, headed, toRegister] = await Promise.all([
    // Payments waiting for my approval (owner, 01-12-2026). Nobody else sees any.
    loadPayments(supabase, ctx.brand.id).then((list) => list.filter((p) => p.myApprovalId)),
    loadRequisitions(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle(),
    // The departments this person heads: "Your department's" counts only these
    // (a Dean or Accounts sees every request, but they aren't all "theirs").
    supabase.from("departments").select("name").eq("organization_id", ctx.brand.id).eq("head_user_id", ctx.user.id),
    // Assets given to me that I still have to register (owner, 28-11-2026).
    supabase.from("issued_units").select("id", { count: "exact", head: true }).eq("organization_id", ctx.brand.id).eq("requester_id", ctx.user.id).is("registered_at", null),
  ]);
  const myDepartments = new Set((headed.data ?? []).map((d) => d.name));
  const currency = currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN");
  const waiting = all.filter((r) => r.myApprovalId);
  const mine = all.filter((r) => r.requesterId === ctx.user.id);
  // The summary (owner, 27-11-2026): what is waiting for them, their own
  // requests, and (an HOD) the department's.
  const OPEN = ["submitted", "need_approved", "selection_pending", "spend_pending", "approved", "ordered"];
  const summary = [
    { label: "Waiting for you", value: waiting.length + payments.length, strong: waiting.length + payments.length > 0 },
    ...((toRegister.count ?? 0) > 0 ? [{ label: "Assets to register", value: toRegister.count ?? 0, strong: true }] : []),
    { label: "Your requests in progress", value: mine.filter((r) => OPEN.includes(r.status)).length },
    { label: "Ordered, on the way to you", value: mine.filter((r) => r.status === "ordered").length },
    ...(() => {
      const others = all.filter((r) => r.requesterId !== ctx.user.id && myDepartments.has(r.departmentName) && OPEN.includes(r.status)).length;
      return others ? [{ label: "Your department's in progress", value: others }] : [];
    })(),
  ];

  return (
    <>
      <ScreenHeader title="Purchase requests" backHref="/mobile/profile" backLabel="Back to profile" />
      <main data-wide className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:px-8 lg:py-6 [&>*]:shrink-0">
        <div className="flex flex-col gap-4 lg:mx-auto lg:w-full lg:max-w-[1120px] lg:gap-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
            <dl className="m-0 grid flex-1 grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
              {summary.map((t) => (
                <div key={t.label} className={cn("flex flex-col gap-0.5 rounded-[14px] border bg-surface p-3 lg:p-4", t.strong ? "border-primary/40" : "border-border")}>
                  <dt className="text-sm text-text-2">{t.label}</dt>
                  <dd className={cn("m-0 text-2xl font-bold tabular-nums", t.strong ? "text-primary-ink" : "text-text")}>{t.value}</dd>
                </div>
              ))}
            </dl>
            <div className="lg:flex lg:items-start">
              <ButtonLink href="/mobile/purchases/new" icon={Plus} block={false} className="max-lg:w-full">
                New purchase request
              </ButtonLink>
            </div>
          </div>

          {payments.length > 0 && (
            <section aria-label="Payments to approve" className="flex flex-col gap-2">
              <CardTitle as="h2">Payments to approve ({payments.length})</CardTitle>
              <div className="flex flex-col gap-2 lg:grid lg:grid-cols-2">
                {payments.map((p) => (
                  <Link key={p.id} href={`/mobile/purchases/payments/${p.id}`} className="no-underline">
                    <Card className="flex-row items-center gap-3">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-2">
                          <IdText>{p.code}</IdText>
                          <span className="text-sm text-text-2">{p.poCode}</span>
                        </span>
                        <span className="truncate text-[17px] font-semibold text-text">{p.vendorName}</span>
                        <span className="text-[15px] font-semibold text-primary-ink tabular-nums">
                          {p.partLabel} · {currency} {formatAmount(p.amount, ctx.locale)}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {waiting.length > 0 && (
            <section aria-label="Waiting for your approval" className="flex flex-col gap-2">
              <CardTitle as="h2">Waiting for your approval ({waiting.length})</CardTitle>
              <div className="flex flex-col gap-2 lg:hidden">
                {waiting.map((r) => (
                  <Row key={r.id} r={r} currency={currency} locale={ctx.locale} timeZone={ctx.timeZone} note={r.currentStep ?? "Your decision"} />
                ))}
              </div>
              <Table rows={waiting} currency={currency} locale={ctx.locale} timeZone={ctx.timeZone} label="Waiting for your approval" showRequester note={(r) => (r.myStage === "selection" ? "Select a quotation" : (r.currentStep ?? "Your decision"))} />
            </section>
          )}

          <section aria-label="My requests" className="flex flex-col gap-2">
            <CardTitle as="h2">My requests</CardTitle>
            {mine.length === 0 ? (
              <p className="m-0 text-[15px] text-text-2">You haven&apos;t asked for anything yet.</p>
            ) : (
              <>
                <div className="flex flex-col gap-2 lg:hidden">
                  {mine.map((r) => (
                    <Row key={r.id} r={r} currency={currency} locale={ctx.locale} timeZone={ctx.timeZone} note={r.currentStep ? `With: ${r.currentStep}` : REQUISITION_STATUS_LABEL[r.status]} />
                  ))}
                </div>
                <Table rows={mine} currency={currency} locale={ctx.locale} timeZone={ctx.timeZone} label="My requests" note={(r) => (r.currentStep ? `With: ${r.currentStep}` : REQUISITION_STATUS_LABEL[r.status])} />
              </>
            )}
          </section>
        </div>
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}

/** The desktop list: one row per request, the whole row opens it. */
function Table({
  rows,
  currency,
  locale,
  timeZone,
  label,
  note,
  showRequester = false,
}: {
  rows: RequisitionRow[];
  currency: string;
  locale: string;
  timeZone: string;
  label: string;
  note: (r: RequisitionRow) => string;
  showRequester?: boolean;
}) {
  const th = "border-b border-border bg-surface px-4 py-2.5 text-left text-[13px] font-semibold text-text-2";
  const td = "border-b border-border px-4 py-3 align-top";
  return (
    <div className="hidden overflow-hidden rounded-[14px] border border-border bg-surface shadow-1 lg:block">
      <table className="w-full border-separate border-spacing-0 text-[15px]" aria-label={label}>
        <thead>
          <tr>
            <th scope="col" className={th}>Request</th>
            {showRequester ? <th scope="col" className={th}>Asked by</th> : null}
            <th scope="col" className={th}>Where it is</th>
            <th scope="col" className={cn(th, "text-right")}>Amount</th>
            <th scope="col" className={cn(th, "text-right")}>Raised</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="group relative hover:bg-sunken">
              <td className={td}>
                <Link href={`/mobile/purchases/${r.id}`} className="flex flex-col gap-0.5 no-underline after:absolute after:inset-0 after:content-['']">
                  <span className="flex items-center gap-2">
                    <IdText>{r.code}</IdText>
                    <Tags r={r} />
                  </span>
                  <span className="font-semibold text-text group-hover:underline">{r.title}</span>
                </Link>
              </td>
              {showRequester ? (
                <td className={cn(td, "text-text-2")}>
                  {r.requesterName}
                  <span className="block text-sm text-text-3">{r.departmentName}</span>
                </td>
              ) : null}
              <td className={cn(td, r.myApprovalId ? "font-semibold text-primary-ink" : "text-text-2")}>
                <span className="flex min-w-[160px] flex-col gap-1.5">
                  <JourneyStrip steps={journey(r)} className="max-w-[220px]" />
                  {note(r)}
                </span>
              </td>
              <td className={cn(td, "text-right tabular-nums")}>
                {currency} {formatAmount(r.estimatedTotal, locale)}
              </td>
              <td className={cn(td, "text-right tabular-nums text-text-2")}>{formatDate(r.createdAt, timeZone)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Where it stands, the same steps as the desk's purchase file (owner,
 *  10-12-2026). Payments aren't shown to requesters and approvers here. */
function journey(r: RequisitionRow) {
  return purchaseJourney({ status: r.status, poStatus: r.poStatus, kind: r.kind, urgent: r.urgent, showPayments: false });
}

/** Service requests, and urgent ones (with the 48-hour aim once missed). */
function Tags({ r }: { r: RequisitionRow }) {
  const late = r.urgent && r.submittedAt && !r.closedAt ? urgentClock(r.submittedAt, null, new Date()).late : false;
  return (
    <>
      {r.kind === "service" ? <span className="rounded-md bg-sunken px-1.5 text-xs font-semibold text-text-2">{REQUEST_KIND_LABEL.service}</span> : null}
      {r.urgent ? <span className="rounded-md bg-danger-tint px-1.5 text-xs font-semibold text-danger-ink">{late ? "Past 48 hours" : "Urgent"}</span> : null}
    </>
  );
}

function Row({ r, currency, locale, timeZone, note }: { r: RequisitionRow; currency: string; locale: string; timeZone: string; note: string }) {
  return (
    <Link href={`/mobile/purchases/${r.id}`} className="no-underline">
      <Card className="flex-row items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <IdText>{r.code}</IdText>
            <span className="text-sm text-text-2">{formatDate(r.createdAt, timeZone)}</span>
            <Tags r={r} />
          </span>
          <span className="truncate text-[17px] font-semibold text-text">{r.title}</span>
          <span className={cn("text-[15px]", r.myApprovalId ? "font-semibold text-primary-ink" : "text-text-2")}>
            {note} · {currency} {formatAmount(r.estimatedTotal, locale)}
          </span>
          <JourneyStrip steps={journey(r)} className="mt-1" />
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
      </Card>
    </Link>
  );
}
