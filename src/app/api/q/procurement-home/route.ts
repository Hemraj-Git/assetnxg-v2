import { loadProcurementHome, seesProcurementHome } from "@/app/admin/procurement/home-server";
import { apiRoute } from "@/lib/query/route";

// Procurement home: what waits for this person, the open requisitions, this
// month's figures and the latest steps. RLS decides what each person sees.
export const GET = apiRoute(({ ctx, supabase }) => loadProcurementHome(supabase, ctx), ({ ctx }) => seesProcurementHome(ctx));
