import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireRequisitionsDesk } from "@/lib/auth";
import { formatDate, todayIso } from "@/lib/dates";
import { FORMER_MEMBER, loadPeopleNames } from "@/lib/people-names";
import { loadUnitsToRegister } from "@/lib/requisitions-server";
import { formatCount } from "@/lib/table-params";
import { UnitsView } from "./units-view";

export const metadata: Metadata = { title: "Assets to register" };

// Assets issued to a requester and not registered yet (owner, 28-11-2026).
// The requester registers their own, here or on the phone; an Admin can
// register any of them. The procurement roles see the list.
export default async function AssetsToRegisterPage() {
  const { ctx, supabase } = await requireRequisitionsDesk();
  const units = await loadUnitsToRegister(supabase, ctx.brand.id);
  const reqIds = [...new Set(units.map((u) => u.requisitionId))];
  const [reqs, buildings, rooms, names] = await Promise.all([
    reqIds.length
      ? supabase.from("requisitions").select("id, code, title").in("id", reqIds)
      : Promise.resolve({ data: [] as { id: string; code: string; title: string }[] }),
    supabase.from("buildings").select("id, name").eq("organization_id", ctx.brand.id).order("name"),
    supabase.from("rooms").select("id, name, code, building_id").eq("organization_id", ctx.brand.id).order("name").limit(3000),
    loadPeopleNames(supabase, units.map((u) => u.requesterId)),
  ]);
  const req = new Map((reqs.data ?? []).map((r) => [r.id, r]));
  const isAdmin = ctx.roles.includes("admin");
  return (
    <PageBody>
      <PageHeader
        title="Assets to register"
        description={
          units.length
            ? `${formatCount(units.length)} issued and not yet on the asset list. The person they were given to registers each one; an Admin can too.`
            : "Every issued asset is on the asset list."
        }
      />
      <UnitsView
        units={units.map((unit) => ({
          unit,
          requisitionCode: req.get(unit.requisitionId)?.code ?? "",
          title: req.get(unit.requisitionId)?.title ?? "",
          givenTo: (unit.requesterId && names.get(unit.requesterId)) || FORMER_MEMBER,
          canRegister: isAdmin || unit.requesterId === ctx.user.id,
        }))}
        places={{
          buildings: buildings.data ?? [],
          rooms: (rooms.data ?? []).map((x) => ({ id: x.id, name: x.name, code: x.code, buildingId: x.building_id })),
        }}
        today={formatDate(todayIso(ctx.timeZone))}
        timeZone={ctx.timeZone}
      />
    </PageBody>
  );
}
