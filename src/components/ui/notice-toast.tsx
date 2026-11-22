"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";

type Notice = { error: string | null; success: string | null };

function show(tone: "success" | "error", message: string) {
  // An error stays up longer, so there's time to read what to do.
  if (tone === "error") toast.error(message, { duration: 8000 });
  else toast.success(message);
}

/**
 * The result of a page action (save, delete, send…) as a toast. Each action
 * returns a new result object, so each one shows once; an unchanged object
 * (a re-render) doesn't show again. Errors inside a form or dialog stay next
 * to the fields (FormMessage), not here.
 */
export function NoticeToast({ notice, successOnly = false }: { notice: Notice; /** Errors shown in the form instead. */ successOnly?: boolean }) {
  const shown = useRef<Notice | null>(null);
  useEffect(() => {
    if (shown.current === notice) return;
    shown.current = notice;
    if (notice.error) {
      if (!successOnly) show("error", notice.error);
    }
    else if (notice.success) show("success", notice.success);
  }, [notice, successOnly]);
  return null;
}

/**
 * A one-off message after a redirect (?saved=1, ?deleted=1, ?created…): shown
 * once, then the flag is taken out of the address so a reload doesn't repeat
 * it. Rendered by the server page only while the flag is there.
 */
export function FlagToast({ message, flag, tone = "success" }: { message: string; flag: string | string[]; tone?: "success" | "error" }) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    show(tone, message);
    const url = new URL(window.location.href);
    for (const f of [flag].flat()) url.searchParams.delete(f);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [message, flag, tone]);
  return null;
}
