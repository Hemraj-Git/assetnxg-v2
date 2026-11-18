import QRCode from "qrcode";

// QR labels (02 "QR codes"): the code itself as vector squares (the same
// for the screen, the print view and the PDF), the link a label holds, and
// the two sheet layouts. All sizes in millimetres on A4 (210 × 297).

export type QrKind = "room" | "asset";

export const MAX_PRINT = 400;

/** The link printed on a label: this client's address + the secret key. */
export function qrUrl(origin: string, key: string): string {
  return `${origin.replace(/\/+$/, "")}/qr/${key}`;
}

/** The QR code's dark squares as runs per row: [row, startCol, length]. */
export type QrRuns = { size: number; runs: [number, number, number][] };

export function qrRuns(text: string): QrRuns {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const runs: [number, number, number][] = [];
  for (let r = 0; r < size; r++) {
    let start = -1;
    for (let c = 0; c <= size; c++) {
      const dark = c < size && qr.modules.get(r, c) === 1;
      if (dark && start < 0) start = c;
      if (!dark && start >= 0) {
        runs.push([r, start, c - start]);
        start = -1;
      }
    }
  }
  return { size, runs };
}

/** SVG path data for the code, with a quiet zone of `quiet` modules. */
export function qrPath({ runs }: QrRuns, quiet = 2): string {
  return runs.map(([r, c, n]) => `M${c + quiet} ${r + quiet}h${n}v1h-${n}z`).join("");
}

/** Sheet layouts: rooms get A6 placards (4 per A4), assets 5 × 5 cm labels
 *  (4 across, 5 down = 20 per A4). */
export const LAYOUTS = {
  room: { cols: 2, rows: 2, width: 105, height: 148.5, marginX: 0, marginY: 0 },
  asset: { cols: 4, rows: 5, width: 50, height: 50, marginX: 5, marginY: 23.5 },
} as const satisfies Record<QrKind, { cols: number; rows: number; width: number; height: number; marginX: number; marginY: number }>;

export const perSheet = (kind: QrKind) => LAYOUTS[kind].cols * LAYOUTS[kind].rows;

/** Split labels into A4 sheets. */
export function toSheets<T>(items: readonly T[], kind: QrKind): T[][] {
  const n = perSheet(kind);
  const sheets: T[][] = [];
  for (let i = 0; i < items.length; i += n) sheets.push(items.slice(i, i + n));
  return sheets;
}

/** Where the i-th label on a sheet sits (top-left corner, mm from the
 *  sheet's top-left). */
export function cellOrigin(kind: QrKind, index: number): { x: number; y: number } {
  const l = LAYOUTS[kind];
  return { x: l.marginX + (index % l.cols) * l.width, y: l.marginY + Math.floor(index / l.cols) * l.height };
}

/** "ROM-0001,ROM-0002" from a query string → a clean, de-duplicated list. */
export function parseCodes(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  const out = new Set<string>();
  for (const part of raw.split(",")) {
    const code = part.trim().toUpperCase();
    if (/^[A-Z]{2,5}-\d{4,}$/.test(code)) out.add(code);
  }
  return [...out].slice(0, MAX_PRINT);
}
