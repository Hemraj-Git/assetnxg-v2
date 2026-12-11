import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { renderStamp } from "@/lib/render-stamp";
import { requireAdminModule } from "@/lib/auth";
import { InspectionsList } from "./inspections-list";

export const metadata: Metadata = { title: "Inspections" };

// Inspections (02 "Inspections"; Inspections module): assign an inspector
// with instructions, conduct from the desk, the report, compliance (passed ÷
// completed), "Not scheduled" as for Preventive. The list is kept in the
// browser (TanStack Query, /api/q/inspections); this page checks access, and
// `renderedAt` (new after each save's refresh) reloads the list.
export default async function InspectionsPage() {
  const { ctx } = await requireAdminModule("inspections");
  return (
    <PageBody>
      <InspectionsList orgId={ctx.brand.id} timeZone={ctx.timeZone} renderedAt={renderStamp()} />
    </PageBody>
  );
}
