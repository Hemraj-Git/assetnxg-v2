import { loadAssetList } from "@/app/admin/assets/list-server";
import { keepsInventory } from "@/lib/auth";
import { apiRoute } from "@/lib/query/route";

// The Assets list: Admins and the inventory keepers, as the page.
export const GET = apiRoute(({ ctx, supabase }) => loadAssetList(supabase, ctx.brand.id), keepsInventory);
