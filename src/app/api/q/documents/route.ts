import { loadDocumentList } from "@/app/admin/documents/list-server";
import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";

// Documents library: Admins, as the page.
export const GET = apiRoute(({ ctx, supabase }) => loadDocumentList(supabase, ctx), ({ ctx }) => isAdmin(ctx.roles));
