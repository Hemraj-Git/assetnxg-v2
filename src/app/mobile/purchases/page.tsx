import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Plus, ShoppingCart } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { currencySymbol, formatAmount } from "@/lib/money";
import { REQUISITION_STATUS_LABEL } from "@/lib/procurement";
import { loadRequisitions, type RequisitionRow } from "@/lib/requisitions-server";
import { cn } from "cn";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { LiveRefresh } from "../live-refresh";

export const metadata: Metadata = { title: "Purchase requests" };

// Purchase requests on the phone (owner, 19-11-2026): HODs and staff raise
// requisitions here and approve the ones waiting for them.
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
  const [all, org] = await Promise.all([
    loadRequisitions(supabase, ctx.brand.id),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const currency = currencySymbol(org.data?.currency ?? "INR");
  const waiting = all.filter((r) => r.myApprovalId);
  const mine = all.filter((r) => r.requesterId === ctx.user.id);

  return (
    <>
      <ScreenHeader title="Purchase requests" backHref="/mobile/profile" backLabel="Back to profile" />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        <ButtonLink href="/mobile/purchases/new" icon={Plus}>
          New purchase request
        </ButtonLink>

        {waiting.length > 0 && (
          <section aria-label="Waiting for your approval" className="flex flex-col gap-2">
            <CardTitle as="h2">Waiting for your approval ({waiting.length})</CardTitle>
            {waiting.map((r) => (
              <Row key={r.id} r={r} currency={currency} timeZone={ctx.timeZone} note={r.currentStep ?? "Your decision"} />
            ))}
          </section>
        )}

        <section aria-label="My requests" className="flex flex-col gap-2">
          <CardTitle as="h2">My requests</CardTitle>
          {mine.length === 0 ? (
            <p className="m-0 text-[15px] text-text-2">You haven&apos;t asked for anything yet.</p>
          ) : (
            mine.map((r) => <Row key={r.id} r={r} currency={currency} timeZone={ctx.timeZone} note={r.currentStep ? `With: ${r.currentStep}` : REQUISITION_STATUS_LABEL[r.status]} />)
          )}
        </section>
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}

function Row({ r, currency, timeZone, note }: { r: RequisitionRow; currency: string; timeZone: string; note: string }) {
  return (
    <Link href={`/mobile/purchases/${r.id}`} className="no-underline">
      <Card className="flex-row items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <IdText>{r.code}</IdText>
            <span className="text-sm text-text-2">{formatDate(r.createdAt, timeZone)}</span>
          </span>
          <span className="truncate text-[17px] font-semibold text-text">{r.title}</span>
          <span className={cn("text-[15px]", r.myApprovalId ? "font-semibold text-primary-ink" : "text-text-2")}>
            {note} · {currency} {formatAmount(r.estimatedTotal)}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
      </Card>
    </Link>
  );
}
