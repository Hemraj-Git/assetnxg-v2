import type { Metadata } from "next";
import { requireProcurementStaff } from "@/lib/auth";
import { renderStamp } from "@/lib/render-stamp";
import { ProcurementHome } from "./procurement-home";

export const metadata: Metadata = { title: "Procurement home" };

// The procurement dashboard (owner, 27-11-2026), where everyone in the flow
// starts on the desk. Its figures are kept in the browser (TanStack Query,
// /api/q/procurement-home and /api/q/procurement-analytics); this page checks
// access, and `renderedAt` (new after each save's refresh) reloads them.
export default async function ProcurementDashboardPage() {
  const { ctx, access } = await requireProcurementStaff();
  return (
    <ProcurementHome
      orgId={ctx.brand.id}
      timeZone={ctx.timeZone}
      figures={access.procurement || access.admin}
      reports={access.reports}
      renderedAt={renderStamp()}
    />
  );
}
