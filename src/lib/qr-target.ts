import "server-only";

import { createClient } from "@/lib/supabase/server";

export type QrTarget = { kind: "room" | "asset"; name: string; code: string };

/** The key in a /qr/<key> path, or null. */
export function qrKeyFromPath(path: unknown): string | null {
  if (typeof path !== "string") return null;
  const m = /^\/qr\/([0-9a-f]{32})$/.exec(path);
  return m ? m[1] : null;
}

/** What a scanned key on this client's address points to: name and number
 *  only (03 §11), via the database's qr_target(). */
export async function lookupQrTarget(slug: string, key: string): Promise<QrTarget | null> {
  if (!/^[0-9a-f]{32}$/.test(key)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("qr_target", { p_slug: slug, p_key: key });
  const row = data?.[0];
  if (!row || (row.kind !== "room" && row.kind !== "asset")) return null;
  return { kind: row.kind, name: row.name, code: row.code };
}
