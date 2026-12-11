"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

// Bot protection on the sign-in forms (owner, 09-12-2026): Cloudflare
// Turnstile, checked by Supabase Auth (Authentication → Attack Protection).
// The widget stays out of sight unless Cloudflare wants the person to tick a
// box. It puts its token in a hidden "captcha" field of the form; the Server
// Action passes it to Supabase. Each token works once, so the widget starts
// again after every answer from the server (`resetKey`).
//
// Without NEXT_PUBLIC_TURNSTILE_SITE_KEY nothing is shown and no token is
// sent, which is right while CAPTCHA is off in Supabase.
//
// The button is never greyed out for the check (owner, 09-12-2026: it took a
// few seconds to turn on). People type while Cloudflare checks; if they press
// before it answers, the button shows it is busy with "Checking…" under it,
// and the form goes ahead by itself once the token comes (useCaptchaGate).

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const CAPTCHA_ON = Boolean(SITE_KEY);
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long the check may take before we offer "Try again". */
const SLOW_MS = 10_000;
/** A failed check starts again by itself this many times before we say so.
 *  Renewals fail most often on a page left open (owner, 10-12-2026): a tab in
 *  the background, a locked phone, a laptop asleep. */
const AUTO_RETRIES = 3;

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

/**
 * Holds a form's submit until the bot check has a token, then sends it.
 * Spread `onSubmit` on the <form>, pass `onReady`/`waiting` to <Captcha>,
 * and show the button as loading while `waiting`.
 */
export function useCaptchaGate() {
  const human = useRef(!CAPTCHA_ON);
  const held = useRef<HTMLFormElement | null>(null);
  const [waiting, setWaiting] = useState(false);
  const onReady = useCallback((ok: boolean) => {
    human.current = ok;
    const form = held.current;
    if (!ok || !form) return;
    held.current = null;
    setWaiting(false);
    // The token is already in the form's hidden "captcha" field.
    setTimeout(() => form.requestSubmit(), 0);
  }, []);
  const onSubmit = useCallback((e: FormEvent<HTMLFormElement>) => {
    if (human.current) return;
    e.preventDefault();
    held.current = e.currentTarget;
    setWaiting(true);
  }, []);
  return { onReady, onSubmit, waiting };
}

/** The widget, inside a <form>. `onReady(true)` once there is a token. */
export function Captcha({
  resetKey,
  onReady,
  action,
  waiting = false,
}: {
  resetKey?: unknown;
  onReady?: (ready: boolean) => void;
  action?: string;
  /** The person pressed the button and the form waits for the check. */
  waiting?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const ready = useRef(onReady);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [failed, setFailed] = useState(false);
  // No token after SLOW_MS: offer to start the check again.
  const [slow, setSlow] = useState(false);
  // Shown only when Cloudflare wants a tick (or it failed); until then it
  // takes no room, cancelling the form's gap-5 above it.
  const [asking, setAsking] = useState(false);
  // Whether there is a pass now, and how many failures in a row.
  const hasToken = useRef(false);
  const failures = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    ready.current = onReady;
  });

  const startClock = useCallback(() => {
    if (slowTimer.current) clearTimeout(slowTimer.current);
    setSlow(false);
    slowTimer.current = setTimeout(() => setSlow(true), SLOW_MS);
  }, []);
  const stopClock = useCallback(() => {
    if (slowTimer.current) clearTimeout(slowTimer.current);
    slowTimer.current = null;
    setSlow(false);
  }, []);
  const retry = useCallback(() => {
    // Cloudflare's script never arrived: only a reload fetches it again.
    if (!widget.current || !window.turnstile) return window.location.reload();
    failures.current = 0;
    hasToken.current = false;
    setFailed(false);
    ready.current?.(false);
    window.turnstile.reset(widget.current);
    startClock();
  }, [startClock]);

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    // A new widget has no token yet, whatever an earlier one had.
    ready.current?.(false);
    let gone = false;
    startClock();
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
            stopClock();
            failures.current = 0;
            hasToken.current = true;
            setFailed(false);
            ready.current?.(true);
          },
          // Tokens last 5 minutes; Cloudflare fetches a new one by itself.
          "expired-callback": () => {
            hasToken.current = false;
            ready.current?.(false);
            startClock();
          },
          // The tick box was shown and not ticked in time: ask again.
          "timeout-callback": () => {
            hasToken.current = false;
            ready.current?.(false);
            if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
          },
          // Usually a renewal that failed on a page left open: start again
          // quietly a few times before telling the person.
          "error-callback": () => {
            hasToken.current = false;
            ready.current?.(false);
            if (failures.current < AUTO_RETRIES) {
              failures.current += 1;
              if (retryTimer.current) clearTimeout(retryTimer.current);
              retryTimer.current = setTimeout(() => {
                if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
              }, 2_000 * failures.current);
              return true; // handled: no error from Cloudflare's script
            }
            stopClock();
            setFailed(true);
            return true;
          },
          "unsupported-callback": () => {
            stopClock();
            setFailed(true);
            ready.current?.(false);
          },
        });
      })
      .catch(() => setFailed(true));
    // Back to a page that was in the background with no pass: check again now,
    // rather than when the person presses the button.
    const onVisible = () => {
      if (document.visibilityState !== "visible" || hasToken.current || !widget.current || !window.turnstile) return;
      failures.current = 0;
      setFailed(false);
      window.turnstile.reset(widget.current);
      startClock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (slowTimer.current) clearTimeout(slowTimer.current);
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [action, startClock, stopClock]);

  // A token is used up by each try: start again after every answer.
  useEffect(() => {
    if (resetKey === undefined || !widget.current || !window.turnstile) return;
    hasToken.current = false;
    ready.current?.(false);
    window.turnstile.reset(widget.current);
    startClock();
  }, [resetKey, startClock]);

  // Pressing the button after a failure starts the check again, once per
  // press (a check that keeps failing must not loop); the form goes ahead by
  // itself once it passes.
  const wasWaiting = useRef(waiting);
  useEffect(() => {
    const pressed = waiting && !wasWaiting.current;
    wasWaiting.current = waiting;
    if (pressed && failed) retry();
  }, [waiting, failed, retry]);

  if (!SITE_KEY) return null;
  const note = failed ? null : waiting && slow ? "slow" : waiting ? "checking" : null;
  return (
    <div className={asking || failed || note ? "flex flex-col gap-1" : "-mt-5 h-0 overflow-hidden"}>
      <div ref={box} />
      {failed && (
        <p role="alert" className="text-small text-danger">
          We couldn&apos;t check that you&apos;re not a robot.{" "}
          <button type="button" onClick={retry} className="font-medium underline underline-offset-2">
            Try again
          </button>
        </p>
      )}
      {note === "checking" && (
        <p role="status" className="text-small text-text-2">
          Checking that you&apos;re not a robot…
        </p>
      )}
      {note === "slow" && (
        <p role="status" className="text-small text-text-2">
          This is taking longer than usual.{" "}
          <button type="button" onClick={retry} className="font-medium text-primary-ink underline underline-offset-2">
            Try again
          </button>
        </p>
      )}
    </div>
  );
}
