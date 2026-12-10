import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { fileHref, loadTask, one } from "../task-data";
import { InventoryTask } from "../tasks";

export const metadata: Metadata = { title: "Add to the inventory" };

// Add a delivery's accepted goods to the inventory, item by item (owner,
// 10-12-2026).
export default async function InventoryPage({ params, searchParams }: PageProps<"/admin/procurement/[ref]/inventory">) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  const grn = one(query.grn);
  const data = await loadTask(ref, "inventory", grn ? `?grn=${encodeURIComponent(grn)}` : "");
  const receipt = grn ? data.po?.receipts.find((r) => r.id === grn && r.status === "signed") : null;
  const waiting = receipt?.lines.some((l) => l.accepted > 0 && !l.stocked) ?? false;
  if (!data.roles.canAct || !data.roles.sparesOn || !receipt || !waiting) redirect(fileHref(data.req.code));
  return (
    <PageBody>
      <InventoryTask data={data} receiptId={receipt.id} />
    </PageBody>
  );
}
