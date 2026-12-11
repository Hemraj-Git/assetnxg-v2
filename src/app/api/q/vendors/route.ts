import { loadVendorList } from "@/app/admin/vendors/list-server";
import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";

// Vendors: Admins, as the page.
export const GET = apiRoute(({ ctx, supabase }) => loadVendorList(supabase, ctx.brand.id, ctx.timeZone), ({ ctx }) => isAdmin(ctx.roles));
