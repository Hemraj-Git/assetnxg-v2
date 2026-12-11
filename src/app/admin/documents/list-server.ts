import "server-only";

import type { getOrgContext } from "@/lib/auth";
import type { createClient } from "@/lib/supabase/server";
import { loadContractRefs } from "../contracts/data";
import type { DocumentLinkRefs } from "./document-dialog";
import { loadContractOptions, loadDocuments, loadSpareOptions, type DocumentRow } from "./data";

type OkContext = Extract<Awaited<ReturnType<typeof getOrgContext>>, { status: "ok" }>;

/** Every document and what it can be linked to; the browser filters, sorts and pages. */
export type DocumentList = { rows: DocumentRow[]; refs: DocumentLinkRefs };

export async function loadDocumentList(supabase: Awaited<ReturnType<typeof createClient>>, ctx: OkContext): Promise<DocumentList> {
  const orgId = ctx.brand.id;
  const assetRefs = await loadContractRefs(supabase, orgId);
  const [contracts, spares] = await Promise.all([
    loadContractOptions(supabase, orgId, assetRefs.vendors),
    ctx.modules.includes("spares") ? loadSpareOptions(supabase, orgId) : Promise.resolve([]),
  ]);
  const rows = await loadDocuments(supabase, orgId, { assets: assetRefs.assets, contracts, spares });
  return { rows, refs: { assets: assetRefs.assets, categories: assetRefs.categories, buildings: assetRefs.buildings, contracts } };
}
