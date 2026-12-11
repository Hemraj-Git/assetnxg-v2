import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { renderStamp } from "@/lib/render-stamp";
import { DocumentsList } from "./documents-list";

export const metadata: Metadata = { title: "Documents" };

// Documents library (02 "Documents"): invoices, warranty cards, user guides
// and AMC contracts, linked to assets and contracts. Files are private to
// this client and open through short-lived links. The list is kept in the
// browser (TanStack Query, /api/q/documents); this page checks access, and
// `renderedAt` (new after each save's refresh) reloads it.
export default async function DocumentsPage() {
  const { ctx } = await requireAdmin();
  return (
    <PageBody>
      <DocumentsList orgId={ctx.brand.id} timeZone={ctx.timeZone} renderedAt={renderStamp()} />
    </PageBody>
  );
}
