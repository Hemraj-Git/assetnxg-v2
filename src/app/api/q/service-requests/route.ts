import { loadRequestList } from "@/app/admin/service-requests/list-server";
import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";
import { FORM_KINDS, requestModule } from "@/lib/service-requests";

// Service requests: Admins, with a module that has requests, as the page.
export const GET = apiRoute(
  ({ ctx, supabase }) => loadRequestList(supabase, ctx.brand.id),
  ({ ctx }) => isAdmin(ctx.roles) && FORM_KINDS.some((k) => ctx.modules.includes(requestModule(k))),
);
