"use client";

import { useTabData } from "../tab-data";
import { TabError, TabLoading } from "../tab-states";
import { CleaningView } from "./cleaning-view";

export function CleaningTab({ orgId, renderedAt }: { orgId: string; renderedAt: number }) {
  const { data, error, refetch } = useTabData(orgId, "cleaning", renderedAt);
  if (error && !data) return <TabError retry={() => void refetch()} />;
  if (!data) return <TabLoading />;
  return <CleaningView jobs={data.jobs} today={data.today} />;
}
