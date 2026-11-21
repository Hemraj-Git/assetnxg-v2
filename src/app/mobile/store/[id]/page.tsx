import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, SearchX } from "lucide-react";
import { ButtonLink, Card, CardTitle, EmptyState, IdText, ScreenHeader } from "@/components/field";
import { formatDate, formatTime } from "@/lib/dates";
import { isId } from "@/lib/form-actions";
import { MATERIAL_STATUS_LABEL, REQUISITION_STATUS_LABEL, isOpenMaterialRequest, shortOf } from "@/lib/procurement";
import { loadMaterialRequest } from "@/lib/store-server";
import { requireField } from "../../field-context";
import { FieldSkeleton } from "../../field-skeleton";
import { LiveRefresh } from "../../live-refresh";
import { StoreRequestActions } from "./store-request-actions";

export const metadata: Metadata = { title: "Store request" };

// One store request: the items, what has been given, and (the requester)
// withdraw it, or raise a purchase request for what the store doesn't have.
export default function StoreRequestPage({ params, searchParams }: PageProps<"/mobile/store/[id]">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <StoreRequest params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function StoreRequest({ params, searchParams }: Pick<PageProps<"/mobile/store/[id]">, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { ctx, supabase } = await requireField({ next: `/mobile/store/${id}` });
  const r = isId(id) && ctx.modules.includes("procurement") && ctx.modules.includes("spares") ? await loadMaterialRequest(supabase, ctx.brand.id, id) : null;
  if (!r) {
    return (
      <>
        <ScreenHeader title="Store request" backHref="/mobile/store" />
        <main className="flex-1 overflow-y-auto p-4">
          <EmptyState icon={SearchX} title="Not found" action={<ButtonLink href="/mobile/store" block={false}>Back to store requests</ButtonLink>}>
            It may belong to another department.
          </EmptyState>
        </main>
      </>
    );
  }
  const when = (ts: string) => `${formatDate(ts, ctx.timeZone)} ${formatTime(ts, ctx.timeZone)}`;
  const done = typeof query.done === "string" ? query.done.slice(0, 200) : null;
  const mine = r.requesterId === ctx.user.id;
  const short = r.lines.reduce((s, l) => s + shortOf(l.quantity, l.issued, l.inStock), 0);

  return (
    <>
      <ScreenHeader kicker={r.code} title={r.purpose} backHref="/mobile/store" />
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
            <span className="rounded-md bg-sunken px-2 py-0.5 text-sm font-semibold">{MATERIAL_STATUS_LABEL[r.status]}</span>
          </div>
          <h2 className="m-0 text-lg font-bold">{r.purpose}</h2>
          <p className="m-0 text-[15px] text-text-2">
            {r.departmentName} · {r.requesterName} · {when(r.createdAt)}
            {r.neededBy ? ` · needed by ${formatDate(r.neededBy)}` : ""}
          </p>
          {r.closedNote ? <p className="m-0 text-[15px] font-medium text-text">{r.status === "cancelled" ? "Withdrawn" : "The store says"}: {r.closedNote}</p> : null}
        </Card>

        <Card>
          <CardTitle>Items</CardTitle>
          <ul className="m-0 flex list-none flex-col p-0">
            {r.lines.map((l) => (
              <li key={l.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
                <span className="text-base font-medium">
                  {l.quantity} × {l.spareName}
                </span>
                <span className="text-sm text-text-2">
                  {l.issued === l.quantity ? "All given" : l.issued > 0 ? `${l.issued} given, ${l.quantity - l.issued} to come` : "Not given yet"}
                  {isOpenMaterialRequest(r.status) && l.quantity > l.issued ? ` · ${l.inStock} in the store` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        {r.requisition ? (
          <Card>
            <CardTitle>Purchase request</CardTitle>
            <p className="m-0 text-[15px]">
              <Link href={`/mobile/purchases/${r.requisition.id}`}>{r.requisition.code}</Link> · {REQUISITION_STATUS_LABEL[r.requisition.status]}
            </p>
          </Card>
        ) : null}

        {mine ? (
          <StoreRequestActions
            id={r.id}
            code={r.code}
            canWithdraw={r.status === "open"}
            shortItems={r.status !== "cancelled" && !r.requisition && short > 0 ? short : 0}
          />
        ) : null}
      </main>
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}
