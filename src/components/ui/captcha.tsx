"use client";

import { useEffect, useRef, useState } from "react";

// Bot protection on the sign-in forms (owner, 09-12-2026): Cloudflare
// Turnstile, checked by Supabase Auth (Authentication → Attack Protection).
// The widget stays out of sight unless Cloudflare wants the person to tick a
// box. It puts its token in a hidden "captcha" field of the form; the Server
// Action passes it to Supabase. Each token works once, so the widget starts
// again after every answer from the server (`resetKey`).
//
// Without NEXT_PUBLIC_TURNSTILE_SITE_KEY nothing is shown and no token is
// sent, which is right while CAPTCHA is off in Supabase.

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const CAPTCHA_ON = Boolean(SITE_KEY);
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("no turnstile")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile blocked"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** The widget, inside a <form>. `onReady(true)` once there is a token. */
export function Captcha({ resetKey, onReady, action }: { resetKey?: unknown; onReady?: (ready: boolean) => void; action?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const ready = useRef(onReady);
  const [failed, setFailed] = useState(false);
  // Shown only when Cloudflare wants a tick (or it failed); until then it
  // takes no room, cancelling the form's gap-5 above it.
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    ready.current = onReady;
  });

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    let gone = false;
    loadTurnstile()
      .then((t) => {
        if (gone || !box.current) return;
        widget.current = t.render(box.current, {
          sitekey: SITE_KEY,
          action,
          theme: "auto",
          size: "flexible",
          appearance: "interaction-only",
          "response-field-name": "captcha",
          "before-interactive-callback": () => setAsking(true),
          "after-interactive-callback": () => setAsking(false),
          callback: () => {
            setFailed(false);
            ready.current?.(true);
          },
          "expired-callback": () => ready.current?.(false),
          "error-callback": () => {
            setFailed(true);
            ready.current?.(false);
          },
        });
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [action]);

  // A token is used up by each try: start again after every answer.
  useEffect(() => {
    if (resetKey === undefined || !widget.current || !window.turnstile) return;
    ready.current?.(false);
    window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return (
    <div className={asking || failed ? "flex flex-col gap-1" : "-mt-5 h-0 overflow-hidden"}>
      <div ref={box} />
      {failed && (
        <p role="alert" className="text-small text-danger">
          We couldn&apos;t check that you&apos;re not a robot. Reload the page and try again.
        </p>
      )}
    </div>
  );
}
