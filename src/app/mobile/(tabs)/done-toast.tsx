"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Toast } from "@/components/field";

/** "WO-PM-2026-0004 completed." after a save, shown once on the list it
 *  returned to (?done=…), then taken out of the address. */
export function DoneToast() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const done = params.get("done");
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!done) return;
    const next = new URLSearchParams(params.toString());
    next.delete("done");
    const qs = next.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    const show = setTimeout(() => setText(done.slice(0, 160)), 0);
    const hide = setTimeout(() => setText(null), 4000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [done, params, pathname, router]);
  if (!text) return null;
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-[calc(104px+env(safe-area-inset-bottom))] z-40">
      <div className="pointer-events-auto">
        <Toast onDismiss={() => setText(null)}>{text}</Toast>
      </div>
    </div>
  );
}
