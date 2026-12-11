"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Toast } from "@/components/field";

/** "WO-PM-2026-0004 completed." after a save, shown once on the list it
 *  returned to (?done=…), then taken out of the address. history.replaceState
 *  (as the desk's FlagToast does), not router.replace: that asked the server
 *  for the whole page again just to tidy the address. */
export function DoneToast() {
  const done = useSearchParams().get("done");
  const shown = useRef<string | null>(null);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    if (!done || shown.current === done) return;
    shown.current = done;
    const url = new URL(window.location.href);
    url.searchParams.delete("done");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    // Not cleared when the address changes (it just did): shown once.
    setTimeout(() => setText(done.slice(0, 160)), 0);
  }, [done]);

  useEffect(() => {
    if (!text) return;
    const hide = setTimeout(() => setText(null), 4000);
    return () => clearTimeout(hide);
  }, [text]);

  if (!text) return null;
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-[calc(104px+env(safe-area-inset-bottom))] z-40">
      <div className="pointer-events-auto">
        <Toast onDismiss={() => setText(null)}>{text}</Toast>
      </div>
    </div>
  );
}
