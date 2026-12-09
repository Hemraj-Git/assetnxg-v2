"use client";

import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createRealtimeClient } from "./client";

export type NotificationChange = "INSERT" | "UPDATE" | "DELETE" | "RECONNECTED";

const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

/**
 * Calls `onChange` when this person's notifications in this client change.
 *
 * Subscribes only once the browser has the sign-in token: joining first
 * meant joining as `anon`, which the database refuses for a user_id filter,
 * and that browser then got no live updates until a reload (audit C5,
 * 07-12-2026). A refused or timed-out join is retried with a growing wait;
 * when a retry gets through, `onChange("RECONNECTED")` lets the screen catch
 * up on what it missed.
 */
export function useNotificationChanges(userId: string, orgId: string, onChange: (change: NotificationChange) => void) {
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  });

  useEffect(() => {
    const supabase = createRealtimeClient();
    let channel: RealtimeChannel | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;
    let missed = false;

    const retry = () => {
      if (stopped) return;
      missed = true;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void connect(), RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
    };

    const connect = async () => {
      if (stopped) return;
      const session = await supabase.auth
        .getSession()
        .then(({ data }) => data.session)
        .catch(() => null);
      if (stopped) return;
      if (!session) return retry();
      await supabase.realtime.setAuth(session.access_token);
      if (channel) {
        const old = channel;
        channel = null;
        await supabase.removeChannel(old);
      }
      if (stopped) return;
      const mine = supabase
        .channel(`notifications:${userId}:${Date.now()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
          const row = payload.new as { organization_id?: string } | null;
          if (row?.organization_id && row.organization_id !== orgId) return;
          handler.current(payload.eventType);
        });
      channel = mine;
      mine.subscribe((status) => {
        if (stopped || channel !== mine) return;
        if (status === "SUBSCRIBED") {
          attempt = 0;
          if (missed) {
            missed = false;
            handler.current("RECONNECTED");
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          retry();
        }
      });
    };

    void connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId, orgId]);
}
