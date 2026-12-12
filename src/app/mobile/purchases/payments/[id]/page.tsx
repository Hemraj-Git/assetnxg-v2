import type { Metadata } from "next";
import { Suspense } from "react";
import { FileText, SearchX } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader, Timeline, type TimelineStep } from "@/components/field";
import { formatDate, formatTime } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { currencySymbol, formatAmount } from "@/lib/money";
import { PAYMENT_STATUS_LABEL } from "@/lib/payments";
import { loadPayment } from "@/lib/payments-server";
import { FILE_KIND_LABEL, procurementFileHref } from "@/lib/procurement-files";
import { requireField } from "../../../field-context";
import { FieldSkeleton } from "../../../field-skeleton";
import { LiveRefresh } from "../../../live-refresh";
import { PaymentDecision } from "./payment-decision";

export const metadata: Metadata = { title: "Payment" };

// One payment on the phone (owner, 01-12-2026): what it is for, and the
// Dean or Director (or whoever "Who approves what" names) decides it.
export default function MobilePaymentPage({ params }: PageProps<"/mobile/purchases/payments/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Payment params={params} />
    </Suspense>
  );
}

async function Payment({ params }: Pick<PageProps<"/mobile/purchases/payments/[id]">, "params">) {
  const { id } = await params;
  const { ctx, supabase } = await requireField({ next: `/mobile/purchases/payments/${id}` });
  const [p, org] = await Promise.all([
    isId(id) && ctx.modules.includes("procurement") ? loadPayment(supabase, ctx.brand.id, id, ctx.user.id) : Promise.resolve(null),
    supabase.from("organizations").select("currency, locale").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  if (!p) {
    return (
      <>
        <ScreenHeader title="Payment" backHref="/mobile/purchases" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="Not found" action={<ButtonLink href="/mobile/purchases" block={false}>Back to purchase requests</ButtonLink>}>
            Only the people who approve or make payments see them.
          </EmptyState>
        </main>
      </>
    );
  }
  const currency = currencySymbol(org.data?.currency ?? "INR", org.data?.locale ?? "en-IN");
  const money = (n: number) => `${currency} ${formatAmount(n, ctx.locale)}`;
  const when = (ts: string) => `${formatDate(ts, ctx.timeZone)} ${formatTime(ts, ctx.timeZone)}`;
  const round = Math.max(0, ...p.approvals.map((a) => a.round));
  const steps: TimelineStep[] = p.approvals
    .filter((a) => a.round === round && a.status !== "cancelled")
    .map((a) => ({
      title: a.label,
      state: a.status === "approved" ? "done" : a.status === "waiting" ? "upcoming" : "current",
      detail: a.decidedAt
        ? `${a.status === "approved" ? "Approved" : a.status === "sent_back" ? "Sent back" : "Rejected"} by ${a.decidedByName}, ${when(a.decidedAt)}${a.remarks ? `: “${a.remarks}”` : ""}`
        : (a.routeNote ?? undefined),
    }));
  const facts: [string, string][] = [
    ["For", `${p.poCode}${p.title ? ` · ${p.title}` : ""}`],
    ["Part", p.partLabel || "—"],
    ["Purchase order total", money(p.poTotal)],
    ["Invoice", [p.invoiceNo, p.invoiceDate ? formatDate(p.invoiceDate) : null].filter(Boolean).join(" · ") || "Not given"],
    ["Asked for by", `${p.requestedBy}, ${when(p.requestedAt)}`],
    ...(p.remarks ? ([["Remarks", p.remarks]] as [string, string][]) : []),
    ...(p.paid ? ([["Paid", money(p.paid)]] as [string, string][]) : []),
    ...(p.closedReason ? ([["Reason", p.closedReason]] as [string, string][]) : []),
  ];

  return (
    <>
      <ScreenHeader kicker={p.code} title={p.vendorName} backHref="/mobile/purchases" />
      <main data-wide className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 lg:px-8 lg:py-6">
        <div className="flex flex-col gap-3.5 lg:mx-auto lg:w-full lg:max-w-[720px] [&>*]:shrink-0">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <IdText>{p.code}</IdText>
              <span className="flex-1" />
              <span className="rounded-md bg-sunken px-2 py-0.5 text-sm font-semibold">{PAYMENT_STATUS_LABEL[p.status]}</span>
            </div>
            <p className="m-0 text-2xl font-bold tabular-nums">{money(p.amount)}</p>
            <dl className="m-0 flex flex-col gap-2">
              {facts.map(([k, v]) => (
                <div key={k} className="flex flex-col">
                  <dt className="text-sm text-text-3">{k}</dt>
                  <dd className="m-0 text-base">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {p.files.length ? (
            <Card>
              <CardTitle>Files</CardTitle>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {p.files.map((f) => (
                  <li key={f.id}>
                    <a href={procurementFileHref(f.path)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 text-base">
                      <FileText className="h-5 w-5 shrink-0 text-text-3" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <span className="text-sm text-text-3">{FILE_KIND_LABEL[f.kind]}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <CardTitle>Approvals</CardTitle>
            {steps.length ? <Timeline label="Approvals" steps={steps} /> : <p className="m-0 text-[15px] text-text-2">No approval was needed.</p>}
          </Card>

          {p.myApprovalId ? <PaymentDecision code={p.code} approvalId={p.myApprovalId} amount={money(p.amount)} vendor={p.vendorName} /> : null}
        </div>
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}
