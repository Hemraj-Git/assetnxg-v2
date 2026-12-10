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

// Tiles the list below covers; and "in progress", which isn't work that waits.
const LISTED = ["approve", "select", "urgent-vendor", "po-generate", "open-req", "open-po"];
// The Executive's quotations are listed; a Manager, who may help, has the tiles.
const LISTED_FOR_EXECUTIVE = ["quotes", "to-hod"];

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
  const listed = ctx.roles.includes("procurement_executive") ? [...LISTED, ...LISTED_FOR_EXECUTIVE] : LISTED;
  const tiles = waitingTiles(input).filter((t) => t.count > 0 && !listed.includes(t.key));
  const none = tiles.length > 0 ? "No requisition is waiting for you" : "Nothing is waiting for you";
  return (
    <RequisitionsList
      member={member}
      query={await searchParams}
      title="Waiting for me"
      back={{ href: "/admin/procurement", label: "Procurement" }}
      describe={(counts) =>
        counts.waiting ? `${formatCount(counts.waiting)} ${counts.waiting === 1 ? "requisition waits" : "requisitions wait"} for you` : none
      }
      only={{ keep: (r) => r.next !== null, empty: `${none}.`, waiting: true }}
      above={tiles.length > 0 ? <WaitingTiles tiles={tiles} currency={currencySymbol(org.data?.currency ?? "INR")} /> : null}
    />
  );
}
