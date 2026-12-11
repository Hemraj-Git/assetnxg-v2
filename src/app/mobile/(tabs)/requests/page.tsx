import type { Metadata } from "next";
import { renderStamp } from "@/lib/render-stamp";
import { requireField } from "../../field-context";
import { RequestsTab } from "./requests-tab";

export const metadata: Metadata = { title: "Requests" };

// My requests (v1 field app): what I raised, and for a guest also earlier
// visits with the same email; their progress and deadline. The list is kept
// in the browser (TanStack Query, /api/q/mobile/requests).
export default async function RequestsPage() {
  const { ctx, role } = await requireField({ tab: "Requests", next: "/mobile/requests" });
  const canRaise = ctx.modules.includes("maintenance") || ctx.modules.includes("housekeeping");
  return <RequestsTab orgId={ctx.brand.id} timeZone={ctx.timeZone} guest={role === "Guest"} canRaise={canRaise} renderedAt={renderStamp()} />;
}
