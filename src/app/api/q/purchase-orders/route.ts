import { loadPoList } from "@/app/admin/procurement/purchase-orders/list-server";
import { deskAccess } from "@/lib/procurement";
import { apiRoute } from "@/lib/query/route";

// Purchase orders: the procurement roles, with the module on (as requireProcurementDesk).
export const GET = apiRoute(
  ({ ctx, supabase }) => loadPoList(supabase, ctx.brand.id),
  ({ ctx }) => ctx.modules.includes("procurement") && deskAccess(ctx.roles, ctx.modules).procurement,
);
