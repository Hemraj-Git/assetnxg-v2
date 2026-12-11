import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { renderStamp } from "@/lib/render-stamp";
import { requireAdmin } from "@/lib/auth";
import { VendorsList } from "./vendors-list";

export const metadata: Metadata = { title: "Vendors" };

// Suppliers and service companies (02 "Vendors"). They have no login; staff
// record their work. AMCs are contracts on assets, recorded with Assets.
// The list is kept in the browser (TanStack Query, /api/q/vendors); this page
// checks access, and `renderedAt` (new after each save's refresh) reloads it.
export default async function VendorsPage() {
  const { ctx } = await requireAdmin();
  return (
    <PageBody>
      <VendorsList orgId={ctx.brand.id} renderedAt={renderStamp()} />
    </PageBody>
  );
}
