import type { Metadata } from "next";
import { requireField } from "../../field-context";
import { ScanView } from "./scan-view";

export const metadata: Metadata = { title: "Scan" };

// Scan (v1 field app, canvas "Scan"): the camera aimed at a room's or an
// asset's QR code, or a room or asset chosen by hand.
export default async function ScanPage() {
  await requireField({ tab: "Scan", next: "/mobile/scan" });
  return <ScanView />;
}
