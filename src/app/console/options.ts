// Choices offered when setting up a client (owner, 11-12-2026: full,
// searchable lists). The database accepts any IANA time zone it knows,
// any 3-letter currency and an xx-YY locale (private.validate_org_settings).

import { currencySymbol, formatAmount } from "@/lib/money";

export type Option = { value: string; label: string; hint?: string };

// Country names to search by, for the zones clients are most likely in.
const ZONE_COUNTRY: Record<string, string> = {
  "Asia/Kolkata": "India",
  "Africa/Lagos": "Nigeria",
  "Asia/Dubai": "United Arab Emirates UAE",
  "Asia/Singapore": "Singapore",
  "Asia/Dhaka": "Bangladesh",
  "Asia/Colombo": "Sri Lanka",
  "Asia/Kathmandu": "Nepal",
  "Asia/Karachi": "Pakistan",
  "Asia/Riyadh": "Saudi Arabia",
  "Asia/Qatar": "Qatar",
  "Asia/Muscat": "Oman",
  "Asia/Kuwait": "Kuwait",
  "Asia/Bahrain": "Bahrain",
  "Africa/Nairobi": "Kenya",
  "Africa/Accra": "Ghana",
  "Africa/Johannesburg": "South Africa",
  "Europe/London": "United Kingdom UK",
  "America/New_York": "United States USA Eastern",
  "Australia/Sydney": "Australia",
};

/** "UTC+05:30", "UTC−03:00", "UTC" for the zone now. */
export function utcOffset(timeZone: string, now: Date = new Date()): string {
  try {
    const name = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
    const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return m ? `UTC${m[1] === "-" ? "−" : "+"}${m[2]}:${m[3]}` : "UTC+00:00";
  } catch {
    return "";
  }
}

function supported(kind: "timeZone" | "currency"): string[] {
  try {
    return Intl.supportedValuesOf(kind);
  } catch {
    return [];
  }
}

let zones: Option[] | null = null;
/** Every time zone: "Asia/Kolkata · UTC+05:30", searchable by city and, for the common ones, country. */
export function timeZoneOptions(): Option[] {
  if (zones) return zones;
  const all = new Set(supported("timeZone"));
  for (const z of [...Object.keys(ZONE_COUNTRY), "UTC"]) all.add(z);
  zones = [...all]
    .map((value) => ({ value, label: `${value} · ${utcOffset(value)}`, hint: ZONE_COUNTRY[value] }))
    .sort((a, b) => a.value.localeCompare(b.value));
  return zones;
}

let currencies: Option[] | null = null;
/** Every currency: "₦ Nigerian Naira (NGN)". */
export function currencyOptions(): Option[] {
  if (currencies) return currencies;
  const names = new Intl.DisplayNames(["en"], { type: "currency" });
  const codes = new Set(supported("currency"));
  for (const c of ["INR", "NGN", "AED", "GBP", "USD", "EUR", "SGD"]) codes.add(c);
  currencies = [...codes]
    .map((value) => {
      const name = names.of(value) ?? value;
      const symbol = currencySymbol(value, "en-GB");
      return { value, label: `${symbol === value ? "" : `${symbol} `}${name} (${value})` };
    })
    .sort((a, b) => a.label.replace(/^\P{L}+\s/u, "").localeCompare(b.label.replace(/^\P{L}+\s/u, "")));
  return currencies;
}

// English with a "." decimal point (amounts are typed that way everywhere).
const ENGLISH_REGIONS = ["IN", "GB", "US", "NG", "AE", "SG", "AU", "BD", "CA", "GH", "HK", "IE", "KE", "LK", "MY", "NP", "NZ", "PH", "PK", "SA", "QA", "OM", "KW", "BH"];

let locales: Option[] | null = null;
/** How amounts are written: "English (Nigeria) · 1,240,000.00". Dates stay DD-MM-YYYY. */
export function localeOptions(): Option[] {
  if (locales) return locales;
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  locales = ENGLISH_REGIONS.map((r) => `en-${r}`)
    .filter((l) => {
      try {
        return new Intl.NumberFormat(l).format(1.5) === "1.5";
      } catch {
        return false;
      }
    })
    .map((value) => ({ value, label: `English (${regions.of(value.slice(3)) ?? value}) · ${formatAmount(1240000, value)}` }));
  return locales;
}

/** The three lists, made on the server and passed to the forms: Node and the
 *  browser name a few places and currencies differently, so building them
 *  twice would not match. */
export type ConsoleChoices = { timeZones: Option[]; currencies: Option[]; locales: Option[] };
export function consoleChoices(): ConsoleChoices {
  return { timeZones: timeZoneOptions(), currencies: currencyOptions(), locales: localeOptions() };
}

/** The list with the current value in it, even if it isn't offered. */
export function withCurrent(options: readonly Option[], current: string): Option[] {
  return options.some((o) => o.value === current) ? [...options] : [{ value: current, label: current }, ...options];
}
