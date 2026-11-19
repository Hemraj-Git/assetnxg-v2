import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { FieldSkeleton } from "./field-skeleton";

export const metadata: Metadata = {
  title: { template: "%s · AssetNXG", default: "Field Operations" },
  // iPhones don't read the manifest's icons or full-screen mode.
  appleWebApp: { capable: true, title: "Field", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1D4ED8" };

// The field app (01 "Two apps in one"): a phone-width column, centred on a
// larger screen. Everything that needs the session streams in behind
// Suspense (Cache Components).
export default function FieldLayout({ children }: LayoutProps<"/mobile">) {
  return (
    <div className="flex h-dvh justify-center bg-bg font-sans text-text">
      <div className="relative flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-bg sm:border-x sm:border-border">
        <Suspense fallback={<FieldSkeleton />}>{children}</Suspense>
      </div>
    </div>
  );
}
