import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { loadAssetRefs } from "../assets/data";
import { refMaps } from "../assets/rows";
import { loadSpares, toSpareRow } from "./data";
import type { SpareRow } from "./data";

/** Every spare, the categories and whether spares can be added yet. */
export type SpareList = { rows: SpareRow[]; categories: { id: string; name: string }[]; ready: boolean };

export async function loadSpareList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string): Promise<SpareList> {
  const [refs, records] = await Promise.all([loadAssetRefs(supabase, orgId), loadSpares(supabase, orgId)]);
  const maps = refMaps(refs);
  return {
    rows: records.map((s) => toSpareRow(s, maps)),
    categories: refs.categories.map((c) => ({ id: c.id, name: c.name })),
    ready: refs.subCategories.length > 0,
  };
}
