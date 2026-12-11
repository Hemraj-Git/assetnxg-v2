import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { QueryProvider } from "@/components/query-provider";
import { DesktopRail, DesktopRailPlaceholder } from "./desktop-rail";
import { DeviceGate } from "./device-gate";
import { FieldSkeleton } from "./field-skeleton";

export const metadata: Metadata = {
  title: { template: "%s · AssetNXG", default: "Field Operations" },
  // iPhones don't read the manifest's icons or full-screen mode.
  appleWebApp: { capable: true, title: "Field", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1D4ED8" };

// The field app (01 "Two apps in one"): a phone-width column, centred on a
// tablet. From 1024 px wide (owner, 26-11-2026) it is a desktop layout: a
// side menu, and the screens at a reading width (760 px), or wider where a
// page marks its <main data-wide> (lists as tables, two columns). On a
// computer, staff with the desktop pages go there instead (DeviceGate; owner,
// 02-12-2026), so that layout is for tablets, guests and clients without
// procurement.
// Everything that needs the session streams in behind Suspense (Cache
// Components).
const READING_WIDTH = "lg:[&_main:not([data-wide])>*]:mx-auto lg:[&_main:not([data-wide])>*]:w-full lg:[&_main:not([data-wide])>*]:max-w-[760px]";

export default function FieldLayout({ children }: LayoutProps<"/mobile">) {
  return (
    <QueryProvider>
    <div className="flex h-dvh justify-center bg-bg font-sans text-text lg:justify-start">
      <Suspense fallback={<DesktopRailPlaceholder />}>
        <DesktopRail />
      </Suspense>
      <div
        className={`relative flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-bg sm:border-x sm:border-border lg:min-w-0 lg:max-w-none lg:flex-1 lg:border-x-0 ${READING_WIDTH}`}
      >
        <Suspense fallback={<FieldSkeleton />}>
          <DeviceGate>{children}</DeviceGate>
        </Suspense>
      </div>
    </div>
    </QueryProvider>
  );
}
