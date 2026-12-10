import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { fileHref, loadTask } from "../task-data";
import { WritePoTask } from "../tasks";

export const metadata: Metadata = { title: "Purchase order" };

// Write the purchase order (owner, 10-12-2026): delivery, terms, documents
// and the payment schedule on one page, then send it to Accounts.
export default async function WritePoPage({ params }: PageProps<"/admin/procurement/[ref]/order">) {
  const { ref } = await params;
  const data = await loadTask(ref, "order");
  if (!data.po || data.po.status !== "draft" || !data.roles.isPm) redirect(fileHref(data.req.code));
  return (
    <PageBody>
      <WritePoTask data={data} />
    </PageBody>
  );
}
