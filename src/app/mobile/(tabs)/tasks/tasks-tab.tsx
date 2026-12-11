"use client";

import { useTabData } from "../tab-data";
import { TabError, TabLoading } from "../tab-states";
import { TasksView } from "./tasks-view";

export function TasksTab({ orgId, timeZone, renderedAt }: { orgId: string; timeZone: string; renderedAt: number }) {
  const { data, error, refetch } = useTabData(orgId, "tasks", renderedAt);
  if (error && !data) return <TabError retry={() => void refetch()} />;
  if (!data) return <TabLoading />;
  return <TasksView jobs={data.jobs} today={data.today} timeZone={timeZone} />;
}
