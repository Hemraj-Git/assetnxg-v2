import type { Metadata } from "next";
import { PageBody } from "@/components/shell/page-header";
import { renderStamp } from "@/lib/render-stamp";
import { FlagToast } from "@/components/ui/notice-toast";
import { requireInventory } from "@/lib/auth";
import { SparesList } from "./spares-list";

export const metadata: Metadata = { title: "Spares & inventory" };

// Spares in stock (02 "Spares (Inventory Hub)"; Spares module): low and out
// of stock first to hand, search, category filter. The list is kept in the
// browser (TanStack Query, /api/q/spares); this page checks access, and
// `renderedAt` (new after each save's refresh) reloads it.
export default async function SparesPage({ searchParams }: PageProps<"/admin/spares">) {
  const { ctx } = await requireInventory();
  const query = await searchParams;
  return (
    <PageBody>
      {query.deleted === "1" && <FlagToast flag="deleted" message="Spare deleted." />}
      <SparesList orgId={ctx.brand.id} renderedAt={renderStamp()} />
    </PageBody>
  );
}
