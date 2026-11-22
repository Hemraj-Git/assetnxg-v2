import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { FlagToast } from "@/components/ui/notice-toast";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { KIND_LABEL } from "@/lib/templates";
import { loadTemplate } from "../data";
import { TemplateEditor } from "../template-editor";

export const metadata: Metadata = { title: "Checklist template" };

// Params are read at request time, inside the admin layout's <Suspense>.
export default async function TemplatePage({ params, searchParams }: PageProps<"/admin/templates/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { ctx, supabase } = await requireAdmin();
  const template = await loadTemplate(supabase, ctx.brand.id, id);
  if (!template) notFound();

  return (
    <PageBody>
      {query.added === "1" && <FlagToast flag="added" message="Template created." />}
      {query.saved === "1" && <FlagToast flag="saved" message="Saved." />}
      <PageHeader
        title={template.title}
        description={`${KIND_LABEL[template.kind]} template · version ${template.version} · last edited ${formatDate(template.updatedAt, ctx.timeZone)}`}
      />
      <TemplateEditor key={`${template.id}-${template.version}-${template.updatedAt}`} kind={template.kind} template={template} usedBy={template.usedBy} />
    </PageBody>
  );
}
