import { loadPeopleList } from "@/app/admin/people/list-server";
import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";

// People: Admins, as the page.
export const GET = apiRoute(({ ctx, supabase }) => loadPeopleList(supabase, ctx.brand.id, ctx.user.id, ctx.timeZone), ({ ctx }) => isAdmin(ctx.roles));
