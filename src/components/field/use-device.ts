"use client";

import { useSyncExternalStore } from "react";

// Browser state read through useSyncExternalStore (v1 useFieldDevice): the
// server render assumes online / in the browser; the first client render
// corrects it.

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Is this phone online? (navigator.onLine can be optimistic, so a save
 *  still reports its own failure.) */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

const STANDALONE = "(display-mode: standalone)";
function subscribeDisplayMode(onChange: () => void) {
  const mq = window.matchMedia?.(STANDALONE);
  mq?.addEventListener?.("change", onChange);
  return () => mq?.removeEventListener?.("change", onChange);
}
const isStandalone = () =>
  !!window.matchMedia?.(STANDALONE).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Opened from the home-screen icon rather than a browser tab. */
export function useInstalledApp(): boolean {
  return useSyncExternalStore(subscribeDisplayMode, isStandalone, () => false);
}
