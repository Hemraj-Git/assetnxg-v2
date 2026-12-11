import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { renderStamp } from "@/lib/render-stamp";
import { FlagToast } from "@/components/ui/notice-toast";
import { requireAssetsView } from "@/lib/auth";
import { AssetsList } from "./assets-list";

export const metadata: Metadata = { title: "Assets" };

// Every asset of this client: search, filters, status tabs; status is
// changed one asset at a time (02 "Assets"; canvas 1a). The list itself is
// kept in the browser (TanStack Query, /api/q/assets); this page only checks
// who may see it. `renderedAt` changes when a save refreshes the page, which
// reloads the list.
export default async function AssetsPage({ searchParams }: PageProps<"/admin/assets">) {
  // Admins, and read only for the people in the procurement flow (owner, 10-12-2026).
  const { ctx, canEdit } = await requireAssetsView();
  const query = await searchParams;
  return (
    <PageBody>
      {query.deleted === "1" && <FlagToast flag="deleted" message="Asset deleted." />}
      <AssetsList orgId={ctx.brand.id} canEdit={canEdit} renderedAt={renderStamp()} />
    </PageBody>
  );
}
