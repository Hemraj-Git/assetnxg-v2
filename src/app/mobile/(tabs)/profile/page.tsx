import type { Metadata } from "next";
import { requireField } from "../../field-context";
import { ProfileView } from "./profile-view";

export const metadata: Metadata = { title: "Profile" };

// Profile (v1 field app, canvas "Profile · Technician" / "Profile · Guest").
export default async function ProfilePage() {
  const { ctx, supabase, role } = await requireField({ tab: "Profile", next: "/mobile/profile" });
  const [profile, membership] = await Promise.all([
    supabase.from("profiles").select("full_name, email, phone").eq("id", ctx.user.id).maybeSingle(),
    supabase.from("memberships").select("department_id").eq("organization_id", ctx.brand.id).eq("user_id", ctx.user.id).maybeSingle(),
  ]);
  const dept = membership.data?.department_id
    ? await supabase.from("departments").select("name").eq("id", membership.data.department_id).maybeSingle()
    : null;
  return (
    <ProfileView
      role={role}
      person={{
        name: profile.data?.full_name || profile.data?.email || "You",
        email: profile.data?.email ?? null,
        phone: profile.data?.phone ?? null,
        department: dept?.data?.name ?? null,
        org: ctx.brand.name,
      }}
    />
  );
}
