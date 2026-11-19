"use client";

import { useCallback, useEffect, useState } from "react";
import { registerPush, unregisterPush } from "@/lib/push-actions";
import { supabaseUrl } from "@/lib/supabase/env";

// Pop-up alerts on this device: the browser's Web Push, through /sw.js and
// the send-push function's public key.

export type PushState = "unsupported" | "blocked" | "off" | "on" | "busy";

const SW = "/sw.js";

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const supported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function usePushAlerts(): { state: PushState; error: string | null; toggle: () => void } {
  const [state, setState] = useState<PushState>("off");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!supported()) return live && setState("unsupported");
      if (Notification.permission === "denied") return live && setState("blocked");
      const reg = await navigator.serviceWorker.getRegistration(SW);
      const sub = await reg?.pushManager.getSubscription();
      if (live) setState(sub ? "on" : "off");
    })().catch(() => live && setState("off"));
    return () => {
      live = false;
    };
  }, []);

  const toggle = useCallback(() => {
    if (state === "busy" || state === "unsupported") return;
    setError(null);
    const was = state;
    setState("busy");
    (async () => {
      const reg = await navigator.serviceWorker.register(SW);
      const current = await reg.pushManager.getSubscription();
      if (was === "on" && current) {
        await unregisterPush(current.endpoint);
        await current.unsubscribe();
        setState("off");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        if (permission === "denied") setError("Alerts are blocked for this site in the browser's settings.");
        return;
      }
      const res = await fetch(`${supabaseUrl()}/functions/v1/send-push`);
      const { publicKey } = (await res.json()) as { publicKey?: string };
      if (!publicKey) throw new Error("no key");
      const sub = current ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      const json = sub.toJSON();
      const result = await registerPush(sub.endpoint, json.keys?.p256dh ?? "", json.keys?.auth ?? "", navigator.userAgent);
      if (result.error) {
        await sub.unsubscribe().catch(() => undefined);
        setError(result.error);
        setState("off");
        return;
      }
      setState("on");
    })().catch(() => {
      setError("Alerts couldn't be turned on in this browser. Try again.");
      setState(was);
    });
  }, [state]);

  return { state, error, toggle };
}
