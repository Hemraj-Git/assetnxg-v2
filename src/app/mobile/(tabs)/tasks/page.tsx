import type { Metadata } from "next";
import { todayIso } from "@/lib/dates";
import { requireField } from "../../field-context";
import { loadMyJobs } from "../../jobs/data";
import { TasksView } from "./tasks-view";

export const metadata: Metadata = { title: "Tasks" };

// Tasks, the technician's home (v1 field app, canvas "Tasks · Technician home").
export default async function TasksPage() {
  const { ctx, supabase } = await requireField({ tab: "Tasks", next: "/mobile/tasks" });
  const jobs = await loadMyJobs(supabase, ctx.brand.id, ctx.user.id, "tasks", ctx.timeZone);
  return <TasksView jobs={jobs} today={todayIso(ctx.timeZone)} timeZone={ctx.timeZone} />;
}
