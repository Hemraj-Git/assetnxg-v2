"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { playChime, unlockAudio, useSoundPreference } from "@/components/shell/use-sound";
import { createRealtimeClient } from "@/lib/supabase/client";

// Keeps the field screens current (v1: live lists and the alert chime): a new
// or changed notification for this person in this client refreshes the
// screen's data (badges, lists, the bell), with a chime for a new one. Phones
// drop the connection in the background, so coming back to the app refreshes
// too. Nothing else is read here; the server loads the data as usual.
export function LiveRefresh({ userId, orgId }: { userId: string; orgId: string }) {
  const router = useRouter();
  const [soundOn] = useSoundPreference();
  const soundRef = useRef(soundOn);

  useEffect(() => {
    soundRef.current = soundOn;
    if (!soundOn) return;
    // Sound can only start after a tap (browser rule).
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, [soundOn]);

  useEffect(() => {
    const supabase = createRealtimeClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const channel = supabase
      .channel(`field:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
        const row = payload.new as { organization_id?: string } | null;
        if (row?.organization_id && row.organization_id !== orgId) return;
        if (payload.eventType === "INSERT" && soundRef.current) playChime();
        refresh();
      })
      .subscribe();

    let hiddenAt = 0;
    const onVisible = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      // Back after more than a few seconds away: what changed meanwhile.
      else if (hiddenAt && Date.now() - hiddenAt > 5000) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [userId, orgId, router]);

  return null;
}
