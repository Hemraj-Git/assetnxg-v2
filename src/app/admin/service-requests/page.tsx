import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { renderStamp } from "@/lib/render-stamp";
import { requireAdmin } from "@/lib/auth";
import { FORM_KINDS, requestModule } from "@/lib/service-requests";
import { RequestsList } from "./requests-list";

export const metadata: Metadata = { title: "Service requests" };

// Service requests (02 "Service requests (desk)"): views, SLA wording, raise
// from the desk, turn into a job, close without a job, SLA hours. No
// Escalated status (owner, 18-11-2026). The list is kept in the browser
// (TanStack Query, /api/q/service-requests); this page checks access, and
// `renderedAt` (new after each save's refresh) reloads the list.
export default async function ServiceRequestsPage() {
  const { ctx } = await requireAdmin();
  const kinds = FORM_KINDS.filter((k) => ctx.modules.includes(requestModule(k)));
  if (kinds.length === 0) notFound();
  return (
    <PageBody>
      <RequestsList orgId={ctx.brand.id} kinds={[...kinds]} timeZone={ctx.timeZone} renderedAt={renderStamp()} />
    </PageBody>
  );
}
