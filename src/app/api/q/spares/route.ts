import { loadSpareList } from "@/app/admin/spares/list-server";
import { keepsInventory } from "@/lib/auth";
import { moduleEnabled } from "@/lib/modules";
import { apiRoute } from "@/lib/query/route";

// Spares & inventory: the module on, Admins and the inventory keepers, as the page.
export const GET = apiRoute(
  ({ ctx, supabase }) => loadSpareList(supabase, ctx.brand.id),
  async (member) => moduleEnabled("spares", member.ctx.modules) && (await keepsInventory(member)),
);
