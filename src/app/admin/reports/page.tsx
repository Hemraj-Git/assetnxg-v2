import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireReports } from "@/lib/auth";
import { canOpenReport, reportsFor } from "@/lib/reports";
import { ReportLibrary } from "./report-parts";

export const metadata: Metadata = { title: "Reports" };

// Report library (02 "Reports"; 05: report library with favourites). Only
// the reports whose module is on are listed; the procurement roles see the
// procurement ones.
export default async function ReportsPage() {
  const { ctx, access } = await requireReports();
  const reports = reportsFor(ctx.modules).filter((r) => canOpenReport(r, access)).map(({ key, title, description, group }) => ({ key, title, description, group }));
  return (
    <PageBody>
      <PageHeader title="Reports" description="Each report can be filtered, printed or saved as PDF, and exported to CSV for Excel. Star the ones you use most." />
      <ReportLibrary reports={reports} />
    </PageBody>
  );
}
