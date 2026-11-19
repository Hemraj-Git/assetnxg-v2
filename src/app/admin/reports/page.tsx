import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { reportsFor } from "@/lib/reports";
import { ReportLibrary } from "./report-parts";

export const metadata: Metadata = { title: "Reports" };

// Report library (02 "Reports"; 05: report library with favourites). Only
// the reports whose module is on are listed.
export default async function ReportsPage() {
  const { ctx } = await requireAdmin();
  const reports = reportsFor(ctx.modules).map(({ key, title, description, group }) => ({ key, title, description, group }));
  return (
    <PageBody>
      <PageHeader title="Reports" description="Each report can be filtered, printed or saved as PDF, and exported to CSV for Excel. Star the ones you use most." />
      <ReportLibrary reports={reports} />
    </PageBody>
  );
}
