import type { Metadata } from "next";
import { requireProcurementStaff } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { currencySymbol } from "@/lib/money";
import { waitingTiles } from "@/lib/procurement-dashboard";
import { loadProcurementDashboard } from "@/lib/procurement-dashboard-server";
import { formatCount } from "@/lib/table-params";
import { RequisitionsList } from "../requisitions/requisitions-list";
import { WaitingTiles } from "../waiting-tiles";

export const metadata: Metadata = { title: "Waiting for me" };

// The list below the tiles is the approvals and selections; "in progress"
// isn't work that waits.
const LISTED = ["approve", "select", "open-req", "open-po"];

// Waiting for me (owner, 02-12-2026): the requisitions whose next step is
// mine, and above them the other work that waits (payments, orders, assets
// to register, work to check).
export default async function WaitingPage({ searchParams }: PageProps<"/admin/procurement/waiting">) {
  const member = await requireProcurementStaff();
  const { ctx, supabase } = member;
  const [{ input }, org] = await Promise.all([
    loadProcurementDashboard(supabase, ctx.brand.id, ctx.user.id, ctx.roles, todayIso(ctx.timeZone)),
    supabase.from("organizations").select("currency").eq("id", ctx.brand.id).maybeSingle(),
  ]);
  const tiles = waitingTiles(input).filter((t) => t.count > 0 && !LISTED.includes(t.key));
  return (
    <RequisitionsList
      member={member}
      query={await searchParams}
      title="Waiting for me"
      describe={(counts) =>
        counts.waiting ? `${formatCount(counts.waiting)} ${counts.waiting === 1 ? "requisition needs" : "requisitions need"} your decision` : "No requisition needs your decision"
      }
      only={{ keep: (r) => r.myApprovalId !== null, empty: "No requisition needs your decision." }}
      above={tiles.length > 0 ? <WaitingTiles tiles={tiles} currency={currencySymbol(org.data?.currency ?? "INR")} /> : null}
    />
  );
}
