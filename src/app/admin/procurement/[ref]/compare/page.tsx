import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { fileHref, loadTask } from "../task-data";
import { CompareTask } from "../tasks";

export const metadata: Metadata = { title: "Compare and select" };

// The HOD compares the quotations side by side and selects one (owner,
// 10-12-2026); others see the same comparison.
export default async function ComparePage({ params }: PageProps<"/admin/procurement/[ref]/compare">) {
  const { ref } = await params;
  const data = await loadTask(ref, "compare");
  if (!data.req.quotations.some((q) => q.status === "received")) redirect(fileHref(data.req.code));
  return (
    <PageBody>
      <CompareTask data={data} />
    </PageBody>
  );
}
