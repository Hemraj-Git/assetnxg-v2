"use client";

import { useState, useTransition } from "react";
import { DoorOpen, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkOutMe } from "@/lib/check-in-actions";

/** "Checked in: <room>" with Check out, while the signed-in person has an
 *  open check-in (05 gap 3). */
export function CheckedInBar({ room, since }: { room: string; since: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-primary/30 bg-primary-weak px-(--gutter) py-2 text-[13px] text-primary-strong">
      <DoorOpen aria-hidden className="size-4 flex-none" />
      <span className="min-w-0 flex-1">
        Checked in: <span className="font-semibold">{room}</span> <span className="opacity-80">since {since}</span>
        {error && <span className="ml-2 font-medium text-danger-ink">{error}</span>}
      </span>
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await checkOutMe();
            setError(r.error);
          })
        }
      >
        <LogOut aria-hidden /> Check out
      </Button>
    </div>
  );
}
