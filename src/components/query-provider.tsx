"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { makeQueryClient } from "@/lib/query/client";

// TanStack Query for the desk and the phone app (see CLAUDE.md, Architecture).
// A new client for each server render, one shared client in the browser
// (Next.js guide: client-side-data-fetching/tanstack-query).

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

/** Empties the browser cache: on sign-out, so the next person on this
 *  browser starts with nothing from the last one. */
export function clearQueryCache() {
  browserQueryClient?.clear();
}

// The inspector, only while developing (never in the built app).
const Devtools =
  process.env.NODE_ENV === "development"
    ? dynamic(() => import("@tanstack/react-query-devtools").then((m) => m.ReactQueryDevtools), { ssr: false })
    : null;

export function QueryProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      {children}
      {Devtools && <Devtools buttonPosition="bottom-left" />}
    </QueryClientProvider>
  );
}
