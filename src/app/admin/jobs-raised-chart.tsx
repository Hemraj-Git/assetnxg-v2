"use client";

import { ChartCard, StackedColumns, type Series } from "@/components/charts/charts";

/** Dashboard · Jobs raised, by period (loaded on its own: see dashboard-parts). */
export function JobsRaisedChartBody({ data, series, subtitle }: { data: Record<string, string | number>[]; series: Series[]; subtitle: string }) {
  return (
    <ChartCard title="Jobs raised" subtitle={subtitle} series={series} data={data} categoryKey="period" categoryLabel="Period">
      {(visible) => <StackedColumns data={data} categoryKey="period" series={visible} />}
    </ChartCard>
  );
}
