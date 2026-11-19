"use client";

import { useState, useTransition } from "react";
import { DoorOpen } from "lucide-react";
import { ActiveRoomBanner, ConfirmSheet, Toast } from "@/components/field";
import { checkOutMe } from "@/lib/check-in-actions";

/** "Active in: <room>" on every tab while checked in, with Check out. */
export function CheckedInBanner({ room, since }: { room: string; since: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <>
      <ActiveRoomBanner room={`${room} · since ${since}`} onCheckOut={() => setAsking(true)} busy={busy} />
      {error && (
        <div className="absolute inset-x-3 bottom-[calc(104px+env(safe-area-inset-bottom))] z-40">
          <Toast tone="error" onDismiss={() => setError(null)}>
            {error}
          </Toast>
        </div>
      )}
      {asking && (
        <ConfirmSheet
          title={`Check out of ${room}?`}
          body="The room shows as free again once everyone has checked out."
          icon={DoorOpen}
          confirmLabel="Check out"
          busy={busy}
          onCancel={() => setAsking(false)}
          onConfirm={() =>
            start(async () => {
              const r = await checkOutMe();
              setAsking(false);
              setError(r.error);
            })
          }
        />
      )}
    </>
  );
}
