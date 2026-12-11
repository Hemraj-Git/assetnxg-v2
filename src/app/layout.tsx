import type { Metadata } from "next";
import localFont from "next/font/local";
import { VersionWatch } from "@/components/shell/version-watch";
import { Toaster } from "@/components/ui/sonner";
import { themeBootScript } from "@/lib/theme";
import { deviceBootScript } from "@/lib/workspace";
import "./globals.css";

// IBM Plex Sans for everything, Plex Mono for record IDs only (canvas · Type).
// Self-hosted (src/app/fonts, OFL): nothing is downloaded from Google at
// build or dev time. A failing Google Fonts download kept the dev server busy
// retrying (23-11-2026). Latin here (preloaded); the Latin Extended part of
// Plex Sans (₹, accented names) is in globals.css as "Plex Sans Ext", loaded
// only when a page uses those characters.
const plexSans = localFont({
  variable: "--font-plex-sans",
  display: "swap",
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
});

const plexMono = localFont({
  variable: "--font-plex-mono",
  display: "swap",
  // Only record IDs use it: fetched when a page shows one, not on every load.
  preload: false,
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
});

// Browser tab: "Assets · AssetNXG". The client brand leads inside the app;
// AssetNXG stays quietly in the tab (white-label rule).
export const metadata: Metadata = {
  title: { template: "%s · AssetNXG", default: "AssetNXG" },
  description: "Facility and asset management",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The boot script sets the "dark" class before React hydrates.
    <html
      lang="en-IN"
      className={`${plexSans.variable} ${plexMono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <script dangerouslySetInnerHTML={{ __html: deviceBootScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        {/* Toasts for the desk and console (the phone app has its own). */}
        <Toaster />
        {/* Offers a reload when a newer version is live (no platform skew protection). */}
        <VersionWatch />
      </body>
    </html>
  );
}
