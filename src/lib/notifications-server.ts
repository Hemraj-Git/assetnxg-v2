import "server-only";

import { cache } from "react";
import type { BellData } from "@/lib/query/shell";
import { createClient } from "@/lib/supabase/server";

export type { BellData };

/** How many the bell shows; older ones stay in the database. */
export const BELL_LIMIT = 50;

/**
 * The bell's list for the signed-in person in this client: newest first,
 * dismissed ones left out, plus the unread count (which may exceed the list).
 * `supabase` must be the client scoped to this organisation (requireMember).
 */
export async function loadBell(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  userId: string,
): Promise<BellData> {
  const [list, unread] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, type, title, body, ref_table, ref_id, ref_number, read_at, created_at")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .is("dismissed_at", null)
      .order("created_at", { ascending: false })
      .limit(BELL_LIMIT),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .is("dismissed_at", null)
      .is("read_at", null),
  ]);

  const failed = list.error ?? unread.error;
  if (failed) throw new Error(`Could not load notifications: ${failed.message}`);

  return {
    items: (list.data ?? []).map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      refTable: n.ref_table,
      refId: n.ref_id,
      refNumber: n.ref_number,
      read: n.read_at !== null,
      createdAt: n.created_at,
    })),
    unread: unread.count ?? 0,
  };
}

/** loadBell once per request, however many parts of the frame show it (the
 *  phone's top bar and its desktop side menu both do). */
export const loadMyBell = cache(async (orgId: string, userId: string): Promise<BellData> => {
  return loadBell(await createClient({ orgId }), orgId, userId);
});
