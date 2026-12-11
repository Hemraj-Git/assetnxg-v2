import { loadDashboard } from "@/app/admin/dashboard-data";
import { isAdmin } from "@/lib/auth";
import { parsePeriod } from "@/lib/dashboard";
import { todayIso } from "@/lib/dates";
import { apiRoute } from "@/lib/query/route";

// The dashboard's figures for ?period= (Admins, as the page).
export const GET = apiRoute(async ({ ctx, supabase }, request) => {
  const period = parsePeriod(new URL(request.url).searchParams.get("period") ?? undefined);
  const today = todayIso(ctx.timeZone);
  const data = await loadDashboard(supabase, ctx.brand.id, ctx.modules, today, ctx.timeZone, period);
  return { ...data, today };
}, ({ ctx }) => isAdmin(ctx.roles));
