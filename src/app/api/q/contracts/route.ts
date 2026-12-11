import { loadContractList } from "@/app/admin/contracts/list-server";
import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";

// Warranty & AMC: Admins, as the page.
export const GET = apiRoute(({ ctx, supabase }) => loadContractList(supabase, ctx), ({ ctx }) => isAdmin(ctx.roles));
