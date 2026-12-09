import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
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
  const list = `/admin/templates?kind=${template.kind}`;

  return (
    <PageBody>
      {query.added === "1" && <FlagToast flag="added" message="Template created." />}
      {query.saved === "1" && <FlagToast flag="saved" message="Saved." />}
      <Link href={list} className="flex w-fit items-center gap-1 text-small text-text-2 hover:text-text">
        <ChevronLeft aria-hidden className="size-3.5" /> {KIND_LABEL[template.kind]} templates
      </Link>
      {query.added === "1" && (
        <FormMessage tone="success">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span>Template created. It can now be added to sub-categories and assets.</span>
            <Link href={list} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Back to the list
            </Link>
            <Link href={`/admin/templates/new?kind=${template.kind}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Create another
            </Link>
          </span>
        </FormMessage>
      )}
      <PageHeader
        title={template.title}
        description={`${KIND_LABEL[template.kind]} template · version ${template.version} · last edited ${formatDate(template.updatedAt, ctx.timeZone)}`}
      />
      <TemplateEditor key={`${template.id}-${template.version}-${template.updatedAt}`} kind={template.kind} template={template} usedBy={template.usedBy} />
    </PageBody>
  );
}
