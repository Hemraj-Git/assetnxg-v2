import type { Metadata } from "next";
import { WorkOrdersPage } from "../work-orders-page";

export const metadata: Metadata = { title: "Preventive work" };

export default function Page({ searchParams }: PageProps<"/admin/work-orders/preventive">) {
  return <WorkOrdersPage kind="preventive" searchParams={searchParams} />;
}
