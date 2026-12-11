import { loadRequisitionList } from "@/app/admin/procurement/requisitions/list-server";
import { deskAccess } from "@/lib/procurement";
import { apiRoute } from "@/lib/query/route";

// Requisitions: every staff member and Admins with the module on (as
// requireProcurementStaff); RLS shows each person only what they may see.
export const GET = apiRoute(
  ({ ctx, supabase }) => loadRequisitionList(supabase, ctx),
  ({ ctx }) => {
    if (!ctx.modules.includes("procurement")) return false;
    const a = deskAccess(ctx.roles, ctx.modules);
    return a.staff || a.procurement || a.admin;
  },
);
