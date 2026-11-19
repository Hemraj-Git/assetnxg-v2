import type { MetadataRoute } from "next";

// Add to home screen: the field app opens full screen on /mobile. No client
// name here: one manifest serves every client, and the app shows the brand
// itself once signed in (white-label rule).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/mobile",
    name: "Field Operations",
    short_name: "Field",
    description: "Jobs, cleaning, inspections and requests on your phone",
    start_url: "/mobile",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F6F7F9",
    theme_color: "#1D4ED8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
