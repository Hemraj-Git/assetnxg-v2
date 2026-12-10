import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { fileHref, loadTask, one } from "../task-data";
import { QuotationTask } from "../tasks";

export const metadata: Metadata = { title: "Quotation" };

// Add a quotation, or change one (?q=), in five steps (owner, 10-12-2026).
export default async function QuotationPage({ params, searchParams }: PageProps<"/admin/procurement/[ref]/quotation">) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  const q = one(query.q);
  const data = await loadTask(ref, "quotation", q ? `?q=${encodeURIComponent(q)}` : "");
  const quote = q ? (data.req.quotations.find((x) => x.id === q && x.status === "received") ?? null) : null;
  if (!data.roles.canAct || (q && !quote) || !["need_approved", "selection_pending"].includes(data.req.status)) redirect(fileHref(data.req.code));
  return (
    <PageBody>
      <QuotationTask data={data} quote={quote} />
    </PageBody>
  );
}
