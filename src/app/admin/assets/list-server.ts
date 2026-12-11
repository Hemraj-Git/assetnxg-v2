import "server-only";

import type { createClient } from "@/lib/supabase/server";
import type { AssetRow } from "./assets-table";
import { loadAssetRefs, loadAssets } from "./data";
import { refMaps, toAssetRow } from "./rows";

type Ref = { id: string; name: string };

/** Everything the Assets list needs: every asset as a row, and the places
 *  and categories for its filters. The browser filters, sorts and pages. */
export type AssetList = {
  rows: AssetRow[];
  refs: {
    campuses: Ref[];
    buildings: (Ref & { campusId: string })[];
    rooms: (Ref & { buildingId: string })[];
    categories: Ref[];
    subCategories: (Ref & { categoryId: string })[];
  };
};

export async function loadAssetList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string): Promise<AssetList> {
  const [refs, records] = await Promise.all([loadAssetRefs(supabase, orgId), loadAssets(supabase, orgId)]);
  const maps = refMaps(refs);
  return {
    rows: records.map((a) => toAssetRow(a, maps)),
    refs: {
      campuses: refs.campuses,
      buildings: refs.buildings,
      rooms: refs.rooms.map((r) => ({ id: r.id, name: r.name, buildingId: r.buildingId })),
      categories: refs.categories,
      subCategories: refs.subCategories.map((s) => ({ id: s.id, name: s.name, categoryId: s.categoryId })),
    },
  };
}
