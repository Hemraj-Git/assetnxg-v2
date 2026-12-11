import type { Metadata } from "next";
import { renderStamp } from "@/lib/render-stamp";
import { requireField } from "../../field-context";
import { InspectionsTab } from "./inspections-tab";

export const metadata: Metadata = { title: "Inspections" };

// Inspections assigned to me (v1 field app, canvas "Inspections"): to do,
// passed, defects found. The list is kept in the browser (TanStack Query,
// /api/q/mobile/inspections).
export default async function InspectionsPage() {
  const { ctx } = await requireField({ tab: "Inspections", next: "/mobile/inspections" });
  return <InspectionsTab orgId={ctx.brand.id} renderedAt={renderStamp()} />;
}
