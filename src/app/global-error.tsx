"use client";

import { useEffect } from "react";

// Last resort, when the root layout itself fails. It renders its own document
// without the app's styles (Next.js docs), so the styles are inline.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en-IN">
      <body style={{ margin: 0, fontFamily: '"Segoe UI", system-ui, sans-serif', background: "#F8FAFC", color: "#0F172A" }}>
        <main role="alert" style={{ maxWidth: 560, margin: "15vh auto 0", padding: "0 16px" }}>
          <h1 style={{ fontSize: 22, fontWeight: 600, margin: "0 0 8px" }}>AssetNXG couldn&apos;t load</h1>
          <p style={{ margin: "0 0 16px", color: "#475569", lineHeight: 1.5 }}>
            Something went wrong, often a dropped connection. Check you&apos;re online, then try again.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ font: "inherit", fontWeight: 500, padding: "8px 16px", borderRadius: 6, border: 0, background: "#1D4ED8", color: "#fff", cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
