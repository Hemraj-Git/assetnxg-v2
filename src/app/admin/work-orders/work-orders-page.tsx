import { notFound } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { renderStamp } from "@/lib/render-stamp";
import { requireAdmin } from "@/lib/auth";
import { kindsFor, type WorkKind } from "@/lib/work-orders";
import { WorkOrdersList } from "./work-orders-list";

type Search = Promise<Record<string, string | string[] | undefined>>;

// Work orders hub (kind = null) and the Preventive / Corrective /
// Housekeeping views of the same table (02 "Work orders"). Only kinds whose
// module is on are shown; the database hides the rest anyway. The list is
// kept in the browser (TanStack Query, /api/q/work-orders); this page checks
// access, and `renderedAt` (new after each save's refresh) reloads the list.
export async function WorkOrdersPage({ kind }: { kind: WorkKind | null; searchParams?: Search }) {
  const { ctx } = await requireAdmin();
  const kinds = kindsFor(ctx.modules);
  if (kinds.length === 0 || (kind && !kinds.includes(kind))) notFound();
  return (
    <PageBody>
      <WorkOrdersList orgId={ctx.brand.id} kind={kind} kinds={[...kinds]} timeZone={ctx.timeZone} renderedAt={renderStamp()} />
    </PageBody>
  );
}
