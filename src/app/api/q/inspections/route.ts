import { loadInspectionList } from "@/app/admin/inspections/list-server";
import { isAdmin } from "@/lib/auth";
import { moduleEnabled } from "@/lib/modules";
import { apiRoute } from "@/lib/query/route";

// Inspections: Admins, with the module on, as the page.
export const GET = apiRoute(
  ({ ctx, supabase }) => loadInspectionList(supabase, ctx.brand.id, ctx.timeZone),
  ({ ctx }) => isAdmin(ctx.roles) && moduleEnabled("inspections", ctx.modules),
);
