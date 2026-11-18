import type { Metadata } from "next";
import { WorkOrdersPage } from "../work-orders-page";

export const metadata: Metadata = { title: "Housekeeping work" };

export default function Page({ searchParams }: PageProps<"/admin/work-orders/housekeeping">) {
  return <WorkOrdersPage kind="housekeeping" searchParams={searchParams} />;
}
