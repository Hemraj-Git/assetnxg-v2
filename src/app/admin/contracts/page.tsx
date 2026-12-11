import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { renderStamp } from "@/lib/render-stamp";
import { ContractsList } from "./contracts-list";

export const metadata: Metadata = { title: "Warranty & AMC" };

// Warranty and AMC contracts covering assets (owner, 18-11-2026; 06 §A).
// Recording is core; reminders come with the Warranty & AMC module. The list
// is kept in the browser (TanStack Query, /api/q/contracts); this page checks
// access, and `renderedAt` (new after each save's refresh) reloads it.
export default async function ContractsPage() {
  const { ctx } = await requireAdmin();
  return (
    <PageBody>
      <ContractsList orgId={ctx.brand.id} timeZone={ctx.timeZone} renderedAt={renderStamp()} />
    </PageBody>
  );
}
