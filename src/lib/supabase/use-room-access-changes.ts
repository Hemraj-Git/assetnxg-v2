"use client";

import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createRealtimeClient } from "./client";

const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

/**
 * Calls `onChange` when someone checks in or out of a room in this client
 * (owner, 09-12-2026: room occupancy on the dashboard, live). Joins once the
 * browser has the sign-in token (RLS limits the rows to this client), and
 * retries a refused or timed-out join, as useNotificationChanges does.
 */
export function useRoomAccessChanges(orgId: string, onChange: () => void) {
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
        .channel(`room-access:${orgId}:${Date.now()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "room_access_logs", filter: `organization_id=eq.${orgId}` }, () => handler.current());
      channel = mine;
      mine.subscribe((status) => {
        if (stopped || channel !== mine) return;
        if (status === "SUBSCRIBED") {
          attempt = 0;
          if (missed) {
            missed = false;
            handler.current();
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
  }, [orgId]);
}
