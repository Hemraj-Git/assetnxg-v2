import "server-only";

import { notFound, redirect } from "next/navigation";
import { requireProcurementStaff } from "@/lib/auth";
import { loadPurchaseFile, resolvePurchaseRef, type PurchaseFileData } from "@/lib/purchase-file-server";

/** A page for a bigger job on a purchase (owner, 10-12-2026): the purchase
 *  it is for, at its canonical address /admin/procurement/<REQ>/<sub>. */
export async function loadTask(ref: string, sub: string, query = ""): Promise<PurchaseFileData> {
  const member = await requireProcurementStaff();
  const found = await resolvePurchaseRef(member.supabase, member.ctx.brand.id, ref);
  if (!found) notFound();
  if (decodeURIComponent(ref) !== found.code) redirect(`/admin/procurement/${encodeURIComponent(found.code)}/${sub}${query}`);
  const data = await loadPurchaseFile(member, found.id);
  if (!data) notFound();
  return data;
}

/** The purchase file's address, with a "done" flag for its toast. */
export const fileHref = (code: string, done?: string) => `/admin/procurement/${encodeURIComponent(code)}${done ? `?done=${done}` : ""}`;

/** One string from the address's query, or null. */
export const one = (v: string | string[] | undefined): string | null => (typeof v === "string" && v ? v : null);
