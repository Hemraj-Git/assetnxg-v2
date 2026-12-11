"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { playChime, unlockAudio, useSoundPreference } from "@/components/shell/use-sound";
import { useNotificationChanges } from "@/lib/supabase/use-notification-changes";

// Keeps the field screens current (v1: live lists and the alert chime): a new
// or changed notification for this person in this client refreshes the
// screen's data (badges, lists, the bell), with a chime for a new one. Phones
// drop the connection in the background, so coming back to the app after a
// minute or more refreshes too. The tab lists are kept in the browser
// (TanStack Query): a refresh re-renders the frame and reloads only the list
// on screen.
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

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 250);
  }, [router]);
  useNotificationChanges(userId, orgId, (change) => {
    if (change === "INSERT" && soundRef.current) playChime();
    refresh();
  });

  useEffect(() => {
    let hiddenAt = 0;
    const onVisible = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      // Back after a minute or more away: what changed meanwhile. (A quick
      // look at another app doesn't reload anything.)
      else if (hiddenAt && Date.now() - hiddenAt > 60_000) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return null;
}
