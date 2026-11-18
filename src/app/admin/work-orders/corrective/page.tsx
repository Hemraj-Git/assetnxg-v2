import type { Metadata } from "next";
import { WorkOrdersPage } from "../work-orders-page";

export const metadata: Metadata = { title: "Corrective work" };

export default function Page({ searchParams }: PageProps<"/admin/work-orders/corrective">) {
  return <WorkOrdersPage kind="corrective" searchParams={searchParams} />;
}
