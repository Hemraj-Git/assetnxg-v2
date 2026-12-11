import { loadBell } from "@/lib/notifications-server";
import { apiRoute } from "@/lib/query/route";

// The bell's list and unread count for the signed-in person in this client.
export const GET = apiRoute(({ ctx, supabase }) => loadBell(supabase, ctx.brand.id, ctx.user.id));
