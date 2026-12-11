import { loadInspectionsTab, loadJobsTab, loadRequestsTab, type InspectionsTab, type JobsTab, type RequestsTab } from "@/app/mobile/tabs-server";
import { fieldRole, hasTab, type FieldTab } from "@/lib/field";
import { apiRoute } from "@/lib/query/route";

// The field app's tabs (Tasks, Cleaning, Inspections, Requests), for people
// whose role has that tab (as requireField). RLS shows only their own work.
const TABS: Record<string, FieldTab> = { tasks: "Tasks", cleaning: "Cleaning", inspections: "Inspections", requests: "Requests" };
const tabOf = (request: Request) => new URL(request.url).pathname.split("/").pop() ?? "";

export const GET = apiRoute<JobsTab | InspectionsTab | RequestsTab>(
  ({ ctx, supabase }, request) => {
    const me = { orgId: ctx.brand.id, userId: ctx.user.id, timeZone: ctx.timeZone, role: fieldRole(ctx.roles)! };
    const tab = tabOf(request);
    if (tab === "tasks" || tab === "cleaning") return loadJobsTab(supabase, me, tab);
    if (tab === "inspections") return loadInspectionsTab(supabase, me);
    return loadRequestsTab(supabase, me);
  },
  ({ ctx }, request) => {
    const role = fieldRole(ctx.roles);
    const tab = TABS[tabOf(request)];
    return Boolean(role && tab && hasTab(role, tab));
  },
);
