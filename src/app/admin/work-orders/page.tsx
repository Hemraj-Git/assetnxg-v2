import type { Metadata } from "next";
import { WorkOrdersPage } from "./work-orders-page";

export const metadata: Metadata = { title: "Work orders" };

export default function Page({ searchParams }: PageProps<"/admin/work-orders">) {
  return <WorkOrdersPage kind={null} searchParams={searchParams} />;
}
