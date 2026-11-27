import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// The purchase order as a PDF (06 §B 5.7: "PDF with T&C"), A4, drawn with
// the standard PDF fonts. Those fonts only have the Windows-1252 letters,
// so text is made safe first: "₹" becomes "Rs.", anything else they can't
// draw becomes "?".

export type PoPdf = {
  org: { name: string; currency: string };
  code: string;
  /** DD-MM-YYYY */
  date: string;
  status: string;
  requisitionCode: string;
  quotationCode: string;
  department: string;
  vendor: { name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null };
  deliverTo: string | null;
  deliverBy: string | null;
  lines: { lineNo: number; description: string; specs: string | null; quantity: string; unit: string; unitPrice: string; taxPercent: string; lineTotal: string }[];
  subtotal: string;
  tax: string;
  total: string;
  terms: string | null;
  notes: string | null;
  issuedBy: string | null;
};

// Windows-1252 letters above 0x7F that aren't Latin-1 (what the standard fonts can draw).
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Text the standard PDF fonts can draw. */
export function pdfSafe(text: string): string {
  return text
    .replace(/₹\s?/g, "Rs. ")
    .replace(/[→←]/g, "-")
    .replace(/\r\n?/g, "\n")
    .split("")
    .map((ch) => {
      const c = ch.charCodeAt(0);
      if (ch === "\n" || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.has(ch)) return ch;
      return "?";
    })
    .join("");
}

/** Lines of `text` that fit `width` points at `size` (words kept whole where they fit). */
export function wrapText(text: string, font: Pick<PDFFont, "widthOfTextAtSize">, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      // A word longer than the line is cut.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let cut = w.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 42;
const INK = rgb(0.067, 0.067, 0.067);
const MUTED = rgb(0.38, 0.38, 0.38);
const RULE = rgb(0.8, 0.8, 0.8);

export async function buildPoPdf(po: PoPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`${po.org.name} · Purchase order ${po.code}`));
  pdf.setCreator("AssetNXG");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cur = pdfSafe(po.org.currency === "INR" ? "Rs." : po.org.currency);

  let page: PDFPage = pdf.addPage(A4);
  let y = A4[1] - MARGIN;
  const right = A4[0] - MARGIN;
  const width = right - MARGIN;

  const text = (t: string, x: number, size = 9.5, font: PDFFont = regular, color = INK) =>
    page.drawText(pdfSafe(t), { x, y, size, font, color });
  const textRight = (t: string, xRight: number, size = 9.5, font: PDFFont = regular) => {
    const s = pdfSafe(t);
    page.drawText(s, { x: xRight - font.widthOfTextAtSize(s, size), y, size, font, color: INK });
  };
  const rule = () => page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 0.6, color: RULE });
  const ensure = (needed: number) => {
    if (y - needed < MARGIN + 30) {
      page = pdf.addPage(A4);
      y = A4[1] - MARGIN;
    }
  };

  // ── Heading ──
  text(po.org.name, MARGIN, 13, bold);
  textRight("PURCHASE ORDER", right, 13, bold);
  y -= 17;
  textRight(po.code, right, 10.5, bold);
  y -= 13;
  // Not final until Accounts approves it (owner's workflow, 24-11-2026).
  const notFinal = po.status === "Draft" || po.status === "With Accounts";
  textRight(`Date ${po.date}${notFinal ? "  ·  DRAFT, NOT APPROVED" : ""}`, right, 9.5);
  y -= 22;
  rule();
  y -= 16;

  // ── Vendor and delivery ──
  const colX = MARGIN + width / 2 + 10;
  const startY = y;
  text("To", MARGIN, 8, bold, MUTED);
  y -= 12;
  for (const line of [po.vendor.name, po.vendor.contactPerson, po.vendor.address, po.vendor.phone, po.vendor.email].filter((v): v is string => Boolean(v))) {
    for (const l of wrapText(line, regular, 9.5, width / 2 - 10)) {
      text(l, MARGIN);
      y -= 12;
    }
  }
  const leftEnd = y;
  y = startY;
  text("Deliver to", colX, 8, bold, MUTED);
  y -= 12;
  for (const l of wrapText(po.deliverTo || "As agreed", regular, 9.5, right - colX)) {
    text(l, colX);
    y -= 12;
  }
  y -= 4;
  for (const [label, value] of [
    ["Deliver by", po.deliverBy ?? "As agreed"],
    ["Requisition", `${po.requisitionCode} · ${po.department}`],
    ["Quotation", po.quotationCode],
  ] as const) {
    text(label, colX, 8, bold, MUTED);
    text(value, colX + 70);
    y -= 12;
  }
  y = Math.min(y, leftEnd) - 12;

  // ── Lines ──
  const cols = { no: MARGIN, item: MARGIN + 20, qty: right - 230, price: right - 150, tax: right - 80, amount: right };
  const header = () => {
    page.drawRectangle({ x: MARGIN, y: y - 4, width, height: 16, color: rgb(0.95, 0.95, 0.95) });
    y += 1;
    text("#", cols.no, 8, bold);
    text("Item", cols.item, 8, bold);
    textRight("Qty", cols.qty + 40, 8, bold);
    textRight(`Price (${cur})`, cols.price + 50, 8, bold);
    textRight("Tax %", cols.tax + 30, 8, bold);
    textRight(`Amount (${cur})`, cols.amount, 8, bold);
    y -= 18;
  };
  header();
  for (const l of po.lines) {
    const desc = wrapText(l.description, regular, 9.5, cols.qty - cols.item - 50);
    const specs = l.specs ? wrapText(l.specs, regular, 8, cols.qty - cols.item - 50) : [];
    ensure(12 * desc.length + 10 * specs.length + 8);
    if (y > A4[1] - MARGIN - 1) header();
    text(String(l.lineNo), cols.no);
    textRight(`${l.quantity} ${l.unit}`, cols.qty + 40);
    textRight(l.unitPrice, cols.price + 50);
    textRight(l.taxPercent, cols.tax + 30);
    textRight(l.lineTotal, cols.amount);
    for (const d of desc) {
      text(d, cols.item);
      y -= 12;
    }
    for (const s of specs) {
      text(s, cols.item, 8, regular, MUTED);
      y -= 10;
    }
    y -= 4;
    rule();
    y -= 12;
  }

  // ── Totals ──
  ensure(50);
  for (const [label, value, strong] of [
    ["Before tax", po.subtotal, false],
    ["Tax", po.tax, false],
    [`Total (${cur})`, po.total, true],
  ] as const) {
    textRight(label, cols.tax + 30, strong ? 10 : 9.5, strong ? bold : regular);
    textRight(value, cols.amount, strong ? 10 : 9.5, strong ? bold : regular);
    y -= 14;
  }
  y -= 10;

  // ── Terms and notes ──
  for (const [title, body] of [
    ["Terms and conditions", po.terms],
    ["Notes", po.notes],
  ] as const) {
    if (!body) continue;
    ensure(30);
    text(title, MARGIN, 9, bold);
    y -= 13;
    for (const l of wrapText(body, regular, 9, width)) {
      ensure(12);
      text(l, MARGIN, 9);
      y -= 12;
    }
    y -= 8;
  }

  // ── Sign-off ──
  ensure(60);
  y -= 24;
  page.drawLine({ start: { x: right - 170, y }, end: { x: right, y }, thickness: 0.6, color: INK });
  y -= 12;
  textRight(po.issuedBy ? `Authorised signatory · ${po.issuedBy}` : "Authorised signatory", right, 8.5);

  for (const [i, p] of pdf.getPages().entries()) {
    p.drawText(pdfSafe(`${po.code} · page ${i + 1} of ${pdf.getPageCount()}`), { x: MARGIN, y: MARGIN - 12, size: 7.5, font: regular, color: MUTED });
  }
  return pdf.save();
}
