"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_TIME_ZONE } from "@/lib/dates";
import { DEFAULT_MONEY, moneyFormatter, type MoneyFormatter } from "@/lib/money";

// The client's currency, number format and time zone for components in the
// browser (owner, 11-12-2026). Mounted by the desk and phone gates from the
// signed-in context; outside them (the console's samples) India's defaults.

type OrgFormat = { currency: string; locale: string; timeZone: string };

const OrgFormatContext = createContext<OrgFormat>({ ...DEFAULT_MONEY, timeZone: DEFAULT_TIME_ZONE });

export function OrgFormatProvider({ currency, locale, timeZone, children }: OrgFormat & { children: ReactNode }) {
  const value = useMemo(() => ({ currency, locale, timeZone }), [currency, locale, timeZone]);
  return <OrgFormatContext.Provider value={value}>{children}</OrgFormatContext.Provider>;
}

/** The client's amounts: symbol, amount(n) "12,40,000.00", money(n) "₹ 12,40,000.00". */
export function useMoney(): MoneyFormatter {
  const { currency, locale } = useContext(OrgFormatContext);
  return useMemo(() => moneyFormatter({ currency, locale }), [currency, locale]);
}

/** The client's time zone, for times of day and "today". */
export function useOrgTimeZone(): string {
  return useContext(OrgFormatContext).timeZone;
}
