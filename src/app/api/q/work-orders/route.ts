import { loadWorkList } from "@/app/admin/work-orders/list-server";
import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";
import { kindsFor, type WorkKind } from "@/lib/work-orders";

// A work orders list: ?kind=preventive|corrective|housekeeping, or none for
// the hub. Admins, with that kind's module on, as the pages.
const kindOf = (request: Request): WorkKind | null => (new URL(request.url).searchParams.get("kind") as WorkKind | null) || null;

export const GET = apiRoute(
  ({ ctx, supabase }, request) => loadWorkList(supabase, ctx.brand.id, ctx.modules, ctx.timeZone, kindOf(request)),
  ({ ctx }, request) => {
    const kinds = kindsFor(ctx.modules);
    const kind = kindOf(request);
    return isAdmin(ctx.roles) && kinds.length > 0 && (kind === null || kinds.includes(kind));
  },
);
