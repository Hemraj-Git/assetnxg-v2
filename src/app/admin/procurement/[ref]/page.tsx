import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { FlagToast } from "@/components/ui/notice-toast";
import { doneMessage } from "@/lib/purchase-done";
import { requireProcurementStaff } from "@/lib/auth";
import { loadPurchaseFile, resolvePurchaseRef } from "@/lib/purchase-file-server";
import { PurchaseFile } from "./purchase-file";

export const metadata: Metadata = { title: "Purchase" };

// The purchase file (owner, 10-12-2026): one page per purchase, at its own
// address (/admin/procurement/REQ-2026-0014). A purchase order's number, or
// either's id from an older link or alert, leads to the same page.
export default async function PurchaseFilePage({ params, searchParams }: PageProps<"/admin/procurement/[ref]">) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  const done = doneMessage(query.done);
  const member = await requireProcurementStaff();
  const found = await resolvePurchaseRef(member.supabase, member.ctx.brand.id, ref);
  if (!found) notFound();
  if (decodeURIComponent(ref) !== found.code) redirect(`/admin/procurement/${encodeURIComponent(found.code)}${done ? `?done=${query.done}` : ""}`);
  const data = await loadPurchaseFile(member, found.id);
  if (!data) notFound();
  return (
    <PageBody>
      {done && <FlagToast flag="done" message={done} />}
      <PurchaseFile key={found.id} data={data} now={new Date().toISOString()} />
    </PageBody>
  );
}
