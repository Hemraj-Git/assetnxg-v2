// Guests (owner, 09-12-2026): visitors who used guest access. Each visit is
// its own guest login, so the list groups them by email: one row per person,
// with their visits, room check-ins and requests.

export type GuestVisit = { userId: string; name: string | null; email: string | null; phone: string | null; joinedAt: string };
export type GuestRow = {
  key: string;
  name: string;
  email: string | null;
  phone: string | null;
  firstVisit: string;
  lastVisit: string;
  visits: number;
  checkIns: number;
  requests: number;
};

/** One row per guest email (a visit without one stands alone), newest
 *  visit first. Name and phone are the latest given. */
export function groupGuests(
  visits: readonly GuestVisit[],
  checkIns: readonly { userId: string | null; guestEmail: string | null }[],
  requests: readonly { requestedBy: string | null; requesterEmail: string | null }[],
): GuestRow[] {
  const keyOf = (email: string | null, userId: string) => (email?.trim() ? `e:${email.trim().toLowerCase()}` : `u:${userId}`);
  const byUser = new Map<string, string>();
  const rows = new Map<string, GuestRow>();
  for (const v of [...visits].sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))) {
    const key = keyOf(v.email, v.userId);
    byUser.set(v.userId, key);
    const row = rows.get(key);
    if (!row) {
      rows.set(key, {
        key,
        name: v.name?.trim() || "Visitor",
        email: v.email?.trim().toLowerCase() || null,
        phone: v.phone?.trim() || null,
        firstVisit: v.joinedAt,
        lastVisit: v.joinedAt,
        visits: 1,
        checkIns: 0,
        requests: 0,
      });
    } else {
      row.visits += 1;
      row.firstVisit = v.joinedAt < row.firstVisit ? v.joinedAt : row.firstVisit;
    }
  }
  const find = (userId: string | null, email: string | null) =>
    (userId && byUser.get(userId) && rows.get(byUser.get(userId)!)) || (email?.trim() ? rows.get(`e:${email.trim().toLowerCase()}`) : undefined);
  for (const c of checkIns) {
    const row = find(c.userId, c.guestEmail);
    if (row) row.checkIns += 1;
  }
  for (const r of requests) {
    const row = find(r.requestedBy, r.requesterEmail);
    if (row) row.requests += 1;
  }
  return [...rows.values()].sort((a, b) => b.lastVisit.localeCompare(a.lastVisit));
}

/** Search by name, email or phone. */
export function matchGuest(row: GuestRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${row.name} ${row.email ?? ""} ${row.phone ?? ""}`.toLowerCase().includes(q);
}
