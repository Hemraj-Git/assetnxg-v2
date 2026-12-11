"use client";

import { useTabData } from "../tab-data";
import { TabError, TabLoading } from "../tab-states";
import { InspectionsView } from "./inspections-view";

export function InspectionsTab({ orgId, renderedAt }: { orgId: string; renderedAt: number }) {
  const { data, error, refetch } = useTabData(orgId, "inspections", renderedAt);
  if (error && !data) return <TabError retry={() => void refetch()} />;
  if (!data) return <TabLoading />;
  return <InspectionsView rows={data.rows} today={data.today} />;
}
