import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireReports } from "@/lib/auth";
import { moduleEnabled } from "@/lib/modules";
import { renderStamp } from "@/lib/render-stamp";
import { canOpenReport, findReport } from "@/lib/reports";
import { ReportView } from "../report-view";

export async function generateMetadata({ params }: PageProps<"/admin/reports/[report]">): Promise<Metadata> {
  const { report } = await params;
  return { title: findReport(report)?.title ?? "Report" };
}

// One report. Its rows are kept in the browser (TanStack Query,
// /api/q/reports/<report>); this page checks who may open it, and
// `renderedAt` (new after a save's refresh) reloads it.
export default async function ReportPage({ params }: PageProps<"/admin/reports/[report]">) {
  const { report } = await params;
  const { ctx, access } = await requireReports();
  const def = findReport(report);
  if (!def || !moduleEnabled(def.module, ctx.modules) || !canOpenReport(def, access)) notFound();
  return <ReportView orgId={ctx.brand.id} orgName={ctx.brand.name} reportKey={def.key} timeZone={ctx.timeZone} renderedAt={renderStamp()} />;
}
