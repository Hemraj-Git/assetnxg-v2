import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import { groupGuests, type GuestVisit } from "@/lib/guests";
import { PeopleTabs } from "../people-tabs";
import { GuestsView } from "./guests-view";

export const metadata: Metadata = { title: "Guests" };

const LIMIT = 5000;

// Visitors who used guest access (owner, 09-12-2026), one row per email.
// Admins only; RLS keeps it to this client and never shows support logins.
export default async function GuestsPage() {
  const { ctx, supabase } = await requireAdmin();
  const org = ctx.brand.id;
  const m = await supabase
    .from("memberships")
    .select("user_id, roles, created_at, profile:profiles!memberships_user_id_fkey(full_name, email, phone)")
    .eq("organization_id", org)
    .contains("roles", ["guest"])
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (m.error) throw new Error(`Could not load guests: ${m.error.message}`);
  const visits: GuestVisit[] = (m.data ?? [])
    // Only guests: someone who is also staff is listed under People.
    .filter((x) => x.roles.length === 1)
    .map((x) => {
      const p = Array.isArray(x.profile) ? x.profile[0] : x.profile;
      return { userId: x.user_id, name: p?.full_name ?? null, email: p?.email ?? null, phone: p?.phone ?? null, joinedAt: x.created_at };
    });
  const ids = visits.map((v) => v.userId);
  const emails = [...new Set(visits.map((v) => v.email?.toLowerCase()).filter((e): e is string => Boolean(e)))];
  const [logs, reqs] = await Promise.all([
    ids.length
      ? supabase.from("room_access_logs").select("user_id, guest_email").eq("organization_id", org).or(`user_id.in.(${ids.join(",")}),guest_email.not.is.null`).limit(LIMIT * 4)
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? supabase.from("service_requests").select("requested_by, requester_email").eq("organization_id", org).in("requested_by", ids).limit(LIMIT * 4)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const rows = groupGuests(
    visits,
    (logs.data ?? []).filter((l) => (l.user_id && ids.includes(l.user_id)) || (l.guest_email && emails.includes(l.guest_email.toLowerCase()))).map((l) => ({ userId: l.user_id, guestEmail: l.guest_email })),
    (reqs.data ?? []).map((r) => ({ requestedBy: r.requested_by, requesterEmail: r.requester_email })),
  );

  return (
    <PageBody>
      <PageHeader
        title="People & departments"
        description={`${rows.length} ${rows.length === 1 ? "guest" : "guests"}, ${visits.length} ${visits.length === 1 ? "visit" : "visits"}`}
      />
      <PeopleTabs active="guests" />
      <GuestsView rows={rows} timeZone={ctx.timeZone} />
    </PageBody>
  );
}
