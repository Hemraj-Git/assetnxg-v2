import type { Metadata } from "next";
import { todayIso } from "@/lib/dates";
import { requireField } from "../../field-context";
import { loadMyJobs } from "../../jobs/data";
import { CleaningView } from "./cleaning-view";

export const metadata: Metadata = { title: "Cleaning" };

// Cleaning, the housekeeper's home (v1 field app, canvas "Cleaning").
export default async function CleaningPage() {
  const { ctx, supabase } = await requireField({ tab: "Cleaning", next: "/mobile/cleaning" });
  const jobs = await loadMyJobs(supabase, ctx.brand.id, ctx.user.id, "cleaning", ctx.timeZone);
  return <CleaningView jobs={jobs} today={todayIso(ctx.timeZone)} />;
}
