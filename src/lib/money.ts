// Amounts on screen, in the client's currency and number format (owner,
// 11-12-2026: each client's console settings drive everything). en-IN groups
// the Indian way (12,40,000.00); en-GB and en-US group by thousands
// (1,240,000.00). Always two decimals. The symbol usually goes in the column
// header ("Purchase cost (₹)"), not in every cell. A currency change
// relabels amounts; nothing is converted.

export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_LOCALE = "en-IN";

/** A client's money settings. */
export type MoneyFormat = { currency: string; locale: string };
export const DEFAULT_MONEY: MoneyFormat = { currency: DEFAULT_CURRENCY, locale: DEFAULT_LOCALE };

const amountFormats = new Map<string, Intl.NumberFormat>();
function amountFormat(locale: string): Intl.NumberFormat {
  let f = amountFormats.get(locale);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
      f = new Intl.NumberFormat(DEFAULT_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    amountFormats.set(locale, f);
  }
  return f;
}

/** "12,40,000.00" (en-IN) or "1,240,000.00" (en-GB, en-US). "" when missing. */
export function formatAmount(value: number | null | undefined, locale: string = DEFAULT_LOCALE): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "";
  return amountFormat(locale).format(value);
}

// Short symbols shared by several currencies: show the code instead.
const AMBIGUOUS = new Set(["$", "Rs", "kr"]);
const symbols = new Map<string, string>();

/**
 * The symbol people expect: ₹, £, €, ₦, ৳, $ for US dollars. Where the
 * usual symbol is only the code (AED, CHF, SGD outside Singapore) or the
 * short one is shared ($, Rs), the code. An unknown code is shown as is.
 */
export function currencySymbol(code: string = DEFAULT_CURRENCY, locale: string = DEFAULT_LOCALE): string {
  const c = code.trim().toUpperCase();
  const key = `${c}|${locale}`;
  const known = symbols.get(key);
  if (known !== undefined) return known;
  let s = c;
  try {
    const part = (display: "symbol" | "narrowSymbol") =>
      new Intl.NumberFormat(locale, { style: "currency", currency: c, currencyDisplay: display }).formatToParts(0).find((p) => p.type === "currency")?.value ?? c;
    s = part("symbol");
    if (s === c) {
      const narrow = part("narrowSymbol");
      if (!AMBIGUOUS.has(narrow)) s = narrow;
    }
  } catch {
    s = c;
  }
  symbols.set(key, s);
  return s;
}

/** "₹ 1,24,000.00": symbol, a space, the amount. "" when missing. */
export function formatMoney(value: number | null | undefined, money: MoneyFormat = DEFAULT_MONEY): string {
  const a = formatAmount(value, money.locale);
  return a ? `${currencySymbol(money.currency, money.locale)} ${a}` : "";
}

/** Everything a screen needs to show a client's amounts. */
export type MoneyFormatter = {
  currency: string;
  locale: string;
  /** ₹, £, ₦, AED… */
  symbol: string;
  /** 12,40,000.00 */
  amount: (value: number | null | undefined) => string;
  /** ₹ 12,40,000.00 */
  money: (value: number | null | undefined) => string;
};

export function moneyFormatter(money: MoneyFormat = DEFAULT_MONEY): MoneyFormatter {
  const symbol = currencySymbol(money.currency, money.locale);
  return {
    currency: money.currency,
    locale: money.locale,
    symbol,
    amount: (v) => formatAmount(v, money.locale),
    money: (v) => {
      const a = formatAmount(v, money.locale);
      return a ? `${symbol} ${a}` : "";
    },
  };
}
