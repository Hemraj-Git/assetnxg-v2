// Query keys for TanStack Query. Every key starts with ["org", orgId], so a
// login that belongs to several clients can never see one client's data in
// another's screens (keys differ), and one call can invalidate everything for
// a client: queryClient.invalidateQueries({ queryKey: qk.org(orgId) }).
// Build keys only here.

export const qk = {
  org: (orgId: string) => ["org", orgId] as const,
  bell: (orgId: string) => ["org", orgId, "bell"] as const,
  navBadges: (orgId: string) => ["org", orgId, "nav-badges"] as const,
  roomsInUse: (orgId: string) => ["org", orgId, "rooms-in-use"] as const,
  /** A whole list (every row; the browser filters, sorts and pages it). */
  list: (orgId: string, name: string, ...scope: string[]) => ["org", orgId, "list", name, ...scope] as const,
};
