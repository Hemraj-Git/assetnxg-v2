import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Package, Plus } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { MATERIAL_STATUS_LABEL, isOpenMaterialRequest } from "@/lib/procurement";
import { loadMaterialRequests, type MaterialRequestRow } from "@/lib/store-server";
import { cn } from "cn";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { LiveRefresh } from "../live-refresh";

export const metadata: Metadata = { title: "Store requests" };

// Store requests on the phone (06 §B 5.11, FL7): staff ask the store for
// items it keeps and see when they are ready to collect.
export default function StorePage() {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Store />
    </Suspense>
  );
}

async function Store() {
  const { ctx, supabase, role } = await requireField({ next: "/mobile/store" });
  const on = role !== "Guest" && ctx.modules.includes("procurement") && ctx.modules.includes("spares");
  if (!on) {
    return (
      <>
        <ScreenHeader title="Store requests" backHref="/mobile/profile" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={Package} title="Store requests aren't open here">
            This organisation doesn&apos;t take store requests through the app.
          </EmptyState>
        </main>
      </>
    );
  }
  const mine = await loadMaterialRequests(supabase, ctx.brand.id, { mine: ctx.user.id });
  const open = mine.filter((r) => isOpenMaterialRequest(r.status));
  const done = mine.filter((r) => !isOpenMaterialRequest(r.status)).slice(0, 30);

  return (
    <>
      <ScreenHeader title="Store requests" backHref="/mobile/profile" backLabel="Back to profile" />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        <ButtonLink href="/mobile/store/new" icon={Plus}>
          Ask the store
        </ButtonLink>

        <section aria-label="Waiting for the store" className="flex flex-col gap-2">
          <CardTitle as="h2">Waiting for the store</CardTitle>
          {open.length === 0 ? (
            <p className="m-0 text-[15px] text-text-2">Nothing waiting.</p>
          ) : (
            open.map((r) => <Row key={r.id} r={r} timeZone={ctx.timeZone} />)
          )}
        </section>

        {done.length > 0 && (
          <section aria-label="Earlier requests" className="flex flex-col gap-2">
            <CardTitle as="h2">Earlier</CardTitle>
            {done.map((r) => (
              <Row key={r.id} r={r} timeZone={ctx.timeZone} />
            ))}
          </section>
        )}
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}

function Row({ r, timeZone }: { r: MaterialRequestRow; timeZone: string }) {
  return (
    <Link href={`/mobile/store/${r.id}`} className="no-underline">
      <Card className="flex-row items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <IdText>{r.code}</IdText>
            <span className="text-sm text-text-2">{formatDate(r.createdAt, timeZone)}</span>
          </span>
          <span className="truncate text-[17px] font-semibold text-text">{r.purpose}</span>
          <span className={cn("text-[15px]", r.status === "part_issued" ? "font-semibold text-primary-ink" : "text-text-2")}>
            {MATERIAL_STATUS_LABEL[r.status]} · {r.lineCount} {r.lineCount === 1 ? "item" : "items"}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
      </Card>
    </Link>
  );
}
