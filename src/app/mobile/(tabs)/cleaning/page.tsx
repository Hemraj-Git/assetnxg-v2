import type { Metadata } from "next";
import { renderStamp } from "@/lib/render-stamp";
import { requireField } from "../../field-context";
import { CleaningTab } from "./cleaning-tab";

export const metadata: Metadata = { title: "Cleaning" };

// Cleaning, the housekeeper's home (v1 field app, canvas "Cleaning"). The
// list is kept in the browser (TanStack Query, /api/q/mobile/cleaning).
export default async function CleaningPage() {
  const { ctx } = await requireField({ tab: "Cleaning", next: "/mobile/cleaning" });
  return <CleaningTab orgId={ctx.brand.id} renderedAt={renderStamp()} />;
}
