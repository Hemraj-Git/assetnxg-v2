import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageBody } from "@/components/shell/page-header";
import { isEditable } from "@/lib/procurement";
import { fileHref, loadTask } from "../task-data";
import { EditRequestTask } from "../tasks";

export const metadata: Metadata = { title: "Change the request" };

// The requester changes a draft or sent-back request.
export default async function EditRequestPage({ params }: PageProps<"/admin/procurement/[ref]/edit">) {
  const { ref } = await params;
  const data = await loadTask(ref, "edit");
  if (data.req.requesterId !== data.me || !isEditable(data.req.status)) redirect(fileHref(data.req.code));
  return (
    <PageBody>
      <EditRequestTask data={data} />
    </PageBody>
  );
}
