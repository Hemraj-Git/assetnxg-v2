"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { VERSION_CHECK_EVERY_MS, VERSION_CHECK_GAP_MS, isNewVersion, isOldVersionError } from "@/lib/app-version";

const TOAST_ID = "new-version";

export function offerReload() {
  toast("A new version of AssetNXG is out", {
    id: TOAST_ID,
    description: "Reload to carry on. Anything not yet saved on this screen is lost.",
    duration: Infinity,
    action: { label: "Reload", onClick: () => window.location.reload() },
  });
}

/**
 * Notices when this tab runs an older version than the one now live, and
 * offers a reload: when the tab comes back into view (after being idle, the
 * usual case) and every 10 minutes while it's open. It also catches the
 * errors an older version makes (an action or code file the server no longer
 * has) that nothing else handles. Next.js itself reloads on a link click once
 * it sees the newer version (next.config deploymentId).
 */
export function VersionWatch() {
  useEffect(() => {
    // Built into this tab's code, so it is the version the tab is running.
    const loaded = process.env.NEXT_PUBLIC_DEPLOYMENT_ID || null;
    let last = 0;
    let offered = false;

    const check = async () => {
      if (!loaded || offered || Date.now() - last < VERSION_CHECK_GAP_MS) return;
      last = Date.now();
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const { id } = (await res.json()) as { id?: string | null };
        if (isNewVersion(loaded, id)) {
          offered = true;
          offerReload();
        }
      } catch {
        // Offline or a blip: try again next time.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onError = (e: ErrorEvent | PromiseRejectionEvent) => {
      const error = "reason" in e ? e.reason : e.error;
      if (isOldVersionError(error)) offerReload();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onError);
    const timer = setInterval(() => void check(), VERSION_CHECK_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onError);
      clearInterval(timer);
    };
  }, []);
  return null;
}
