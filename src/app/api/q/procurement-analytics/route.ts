import { loadHomeAnalytics, seesProcurementFigures } from "@/app/admin/procurement/home-server";
import { apiRoute } from "@/lib/query/route";

// The year's orders by department, for the procurement roles and Admins.
export const GET = apiRoute(({ ctx, supabase }) => loadHomeAnalytics(supabase, ctx), ({ ctx }) => seesProcurementFigures(ctx));
