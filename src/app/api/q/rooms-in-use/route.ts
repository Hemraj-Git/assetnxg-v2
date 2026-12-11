import { isAdmin } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";
import { loadRoomsInUse } from "@/lib/rooms-in-use-server";

// Dashboard · Rooms in use now. Admins only, as the dashboard.
export const GET = apiRoute(({ ctx, supabase }) => loadRoomsInUse(supabase, ctx.brand.id), ({ ctx }) => isAdmin(ctx.roles));
