import { loadReportPage, openableReport } from "@/app/admin/reports/report-server";
import { todayIso } from "@/lib/dates";
import { parseFilters } from "@/lib/reports";
import { apiRoute } from "@/lib/query/route";

// One report with the filters in the query string (as the report page's
// address), for whoever may open it.
const keyOf = (request: Request) => decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");

export const GET = apiRoute(
  async (member, request) => {
    const def = await openableReport(member, keyOf(request));
    if (!def) throw new Error("Report not found");
    const query = Object.fromEntries(new URL(request.url).searchParams.entries());
    const filters = parseFilters(query, todayIso(member.ctx.timeZone));
    return loadReportPage(member.supabase, member.ctx, def, filters);
  },
  async (member, request) => (await openableReport(member, keyOf(request))) !== null,
);
