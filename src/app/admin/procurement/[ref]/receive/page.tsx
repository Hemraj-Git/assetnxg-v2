import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { fileHref, loadTask, one } from "../task-data";
import { ReceiveTask } from "../tasks";

export const metadata: Metadata = { title: "Record goods received" };

const RECEIVABLE = ["issued", "acknowledged", "part_received"];

// Record a delivery against the purchase order, or change one not yet
// marked received (?grn=), on its own page (owner, 10-12-2026).
export default async function ReceivePage({ params, searchParams }: PageProps<"/admin/procurement/[ref]/receive">) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  const grn = one(query.grn);
  const data = await loadTask(ref, "receive", grn ? `?grn=${encodeURIComponent(grn)}` : "");
  const po = data.po;
  const draft = grn ? po?.receipts.find((r) => r.id === grn && r.status === "draft") : null;
  const ok = data.roles.canAct && po && po.kind === "goods" && (grn ? Boolean(draft) : RECEIVABLE.includes(po.status) && !po.receipts.some((r) => r.status === "draft"));
  if (!ok) redirect(fileHref(data.req.code));
  return (
    <PageBody>
      <ReceiveTask data={data} receiptId={grn} />
    </PageBody>
  );
}
