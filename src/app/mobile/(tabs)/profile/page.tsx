import type { Metadata } from "next";
import { hasBothWorkspaces } from "@/lib/workspace-server";
import { myPendingApprovals } from "@/lib/approvals-server";
import { requireField } from "../../field-context";
import { ProfileView } from "./profile-view";

export const metadata: Metadata = { title: "Profile" };

// Profile (v1 field app, canvas "Profile · Technician" / "Profile · Guest").
// With procurement on, staff also find their purchase requests here (owner,
// 19-11-2026: HODs and staff raise and approve them on the phone).
export default async function ProfilePage() {
  const { ctx, supabase, role } = await requireField({ tab: "Profile", next: "/mobile/profile" });
  const purchasesOn = role !== "Guest" && ctx.modules.includes("procurement");
  const [profile, membership, waiting] = await Promise.all([
    supabase.from("profiles").select("full_name, email, phone").eq("id", ctx.user.id).maybeSingle(),
    supabase.from("memberships").select("department_id").eq("organization_id", ctx.brand.id).eq("user_id", ctx.user.id).maybeSingle(),
    purchasesOn ? myPendingApprovals(ctx.brand.id).then((data) => ({ data }), () => ({ data: [] })) : Promise.resolve({ data: [] }),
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
      desktop={hasBothWorkspaces(ctx)}
      purchases={purchasesOn ? { waiting: (waiting.data ?? []).length } : null}
    />
  );
}
