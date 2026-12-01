import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// The purchase order as a PDF (06 §B 5.7: "PDF with T&C"), A4, drawn with
// the standard PDF fonts. Those fonts only have the Windows-1252 letters,
// so text is made safe first: "₹" becomes "Rs.", anything else they can't
// draw becomes "?".

export type PoPdf = {
  org: {
    name: string;
    currency: string;
    /** The client's address and GST number (Procurement → PO terms). */
    address?: string | null;
    gstNo?: string | null;
  };
  code: string;
  /** DD-MM-YYYY */
  date: string;
  status: string;
  requisitionCode: string;
  quotationCode: string;
  department: string;
  /** Goods or a service: the date reads "Delivery" or "Service completion". */
  kind?: "goods" | "service";
  vendor: {
    name: string;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    gstin?: string | null;
    altPhone?: string | null;
    bankDetails?: string | null;
  };
  deliverTo: string | null;
  deliveryPhone?: string | null;
  invoiceTo?: string | null;
  deliveryMethod?: string | null;
  deliverBy: string | null;
  lines: {
    lineNo: number;
    /** The inventory item's code, when known. */
    productId?: string | null;
    description: string;
    specs: string | null;
    quantity: string;
    unit: string;
    unitPrice: string;
    taxPercent: string;
    /** Before GST. */
    lineTotal: string;
    gstAmount?: string;
    netPrice?: string;
  }[];
  subtotal: string;
  tax: string;
  total: string;
  /** What the vendor must provide, by heading ("Delivery requirement"…). */
  checklist?: { heading: string; items: string[] }[];
  paymentMode?: string | null;
  deliveryTerms?: string | null;
  paymentTerms?: string | null;
  /** How it is paid (owner, 01-12-2026), each amount already written. */
  schedule?: { label: string; percent: string; amount: string; due: string }[];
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

// Laid out as the SoMS purchase order (owner's sample, 28-11-2026): heading,
// supplier details, product or service details, address details, what the
// vendor must provide, payment and terms, then the two signatures.
export async function buildPoPdf(po: PoPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`${po.org.name} · Purchase order ${po.code}`));
  pdf.setCreator("AssetNXG");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cur = pdfSafe(po.org.currency === "INR" ? "Rs." : po.org.currency);
  const service = po.kind === "service";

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
  const band = (title: string) => {
    ensure(40);
    page.drawRectangle({ x: MARGIN, y: y - 4, width, height: 15, color: rgb(0.88, 0.88, 0.88) });
    text(title, MARGIN + 4, 9, bold);
    y -= 20;
  };
  /** Label: value pairs in a column; returns the lowest y used. */
  const pairs = (rows: [string, string | null | undefined][], x: number, colWidth: number, labelWidth: number) => {
    for (const [label, value] of rows) {
      if (!value) continue;
      const lines = wrapText(value, regular, 9, colWidth - labelWidth);
      text(label, x, 8, bold, MUTED);
      for (const l of lines) {
        text(l, x + labelWidth, 9);
        y -= 11.5;
      }
    }
    return y;
  };

  // ── Heading ──
  text(po.org.name, MARGIN, 13, bold);
  textRight("PURCHASE ORDER", right, 13, bold);
  y -= 13;
  const headTop = y;
  for (const l of wrapText([po.org.address, po.org.gstNo ? `GSTIN: ${po.org.gstNo}` : null].filter(Boolean).join("\n"), regular, 8.5, width / 2)) {
    text(l, MARGIN, 8.5, regular, MUTED);
    y -= 10.5;
  }
  const headLeft = y;
  y = headTop;
  // Not final until Accounts approves it (owner's workflow, 24-11-2026).
  const notFinal = po.status === "Draft" || po.status === "With Accounts";
  textRight(`P O No. ${po.code}`, right, 10, bold);
  y -= 12;
  textRight(`P O Date ${po.date}${notFinal ? "  ·  DRAFT, NOT APPROVED" : ""}`, right, 9);
  y = Math.min(y - 14, headLeft - 6);
  rule();
  y -= 14;

  // ── Supplier details ──
  band("Supplier details");
  const colX = MARGIN + width / 2 + 8;
  const half = width / 2 - 8;
  let top = y;
  const leftEnd = pairs(
    [
      ["Company name", po.vendor.name],
      ["Address", po.vendor.address],
      ["GSTIN", po.vendor.gstin],
      ["Bank details", po.vendor.bankDetails],
    ],
    MARGIN,
    half,
    72,
  );
  y = top;
  const rightEnd = pairs(
    [
      ["Contact person", po.vendor.contactPerson],
      ["Phone no.", po.vendor.phone],
      ["Alternative no.", po.vendor.altPhone],
      ["Email", po.vendor.email],
      ["Requisition", `${po.requisitionCode} · ${po.department}`],
      ["Quotation", po.quotationCode],
    ],
    colX,
    half,
    78,
  );
  y = Math.min(leftEnd, rightEnd) - 8;

  // ── Product or service details ──
  band(service ? "Service details" : "Product details");
  // Right edges of the number columns.
  const c = {
    no: MARGIN,
    pid: MARGIN + 22,
    item: MARGIN + 80,
    qty: right - 238,
    price: right - 176,
    gstp: right - 140,
    gst: right - 80,
    net: right,
  };
  const header = () => {
    page.drawRectangle({ x: MARGIN, y: y - 4, width, height: 16, color: rgb(0.95, 0.95, 0.95) });
    y += 1;
    text("Sl.", c.no, 7.5, bold);
    text("Product ID", c.pid, 7.5, bold);
    text("Description", c.item, 7.5, bold);
    textRight("Qty / unit", c.qty, 7.5, bold);
    textRight("Unit price", c.price, 7.5, bold);
    textRight("GST %", c.gstp, 7.5, bold);
    textRight("GST amt", c.gst, 7.5, bold);
    textRight(`Net (${cur})`, c.net, 7.5, bold);
    y -= 18;
  };
  header();
  for (const l of po.lines) {
    const desc = wrapText(l.description, regular, 9, c.qty - 52 - c.item);
    const specs = l.specs ? wrapText(l.specs, regular, 7.5, c.qty - 52 - c.item) : [];
    const pid = wrapText(l.productId ?? "—", regular, 7.5, c.item - c.pid - 4);
    ensure(11.5 * Math.max(desc.length, pid.length) + 9 * specs.length + 8);
    if (y > A4[1] - MARGIN - 1) header();
    text(String(l.lineNo), c.no, 9);
    textRight(`${l.quantity} ${l.unit}`, c.qty, 9);
    textRight(l.unitPrice, c.price, 9);
    textRight(l.taxPercent, c.gstp, 9);
    textRight(l.gstAmount ?? "—", c.gst, 9);
    textRight(l.netPrice ?? l.lineTotal, c.net, 9);
    const rowTop = y;
    for (const p of pid) {
      text(p, c.pid, 7.5, regular, MUTED);
      y -= 11.5;
    }
    const pidEnd = y;
    y = rowTop;
    for (const d of desc) {
      text(d, c.item, 9);
      y -= 11.5;
    }
    for (const s of specs) {
      text(s, c.item, 7.5, regular, MUTED);
      y -= 9;
    }
    y = Math.min(y, pidEnd) - 3;
    rule();
    y -= 12;
  }
  ensure(50);
  for (const [label, value, strong] of [
    ["Total net price (before GST)", po.subtotal, false],
    ["Total GST", po.tax, false],
    [`Total price (${cur})`, po.total, true],
  ] as const) {
    textRight(label, c.net - 84, strong ? 10 : 9, strong ? bold : regular);
    textRight(value, c.net, strong ? 10 : 9, strong ? bold : regular);
    y -= 13;
  }
  y -= 6;

  // ── Address details ──
  band("Address details");
  top = y;
  const aLeft = pairs(
    [
      ["Deliver to", po.deliverTo || "As agreed"],
      ["Phone no.", po.deliveryPhone],
      ["Delivery method", po.deliveryMethod],
    ],
    MARGIN,
    half,
    72,
  );
  y = top;
  const aRight = pairs(
    [
      ["Invoice to", po.invoiceTo],
      ["GST no.", po.org.gstNo],
      [service ? "Completion date" : "Delivery date", po.deliverBy ?? "As agreed"],
    ],
    colX,
    half,
    78,
  );
  y = Math.min(aLeft, aRight) - 8;

  // ── What the vendor must provide ──
  const checks = (po.checklist ?? []).filter((g) => g.items.length);
  if (checks.length) {
    band(service ? "Service checklist" : "Procurement checklist");
    for (const g of checks) {
      ensure(24);
      text(g.heading, MARGIN, 8.5, bold, MUTED);
      y -= 12;
      for (const item of g.items) {
        ensure(12);
        page.drawRectangle({ x: MARGIN + 2, y: y - 1, width: 7, height: 7, borderColor: INK, borderWidth: 0.6 });
        page.drawLine({ start: { x: MARGIN + 3, y: y + 2.5 }, end: { x: MARGIN + 5, y: y + 0.5 }, thickness: 0.9, color: INK });
        page.drawLine({ start: { x: MARGIN + 5, y: y + 0.5 }, end: { x: MARGIN + 8.5, y: y + 5 }, thickness: 0.9, color: INK });
        text(item, MARGIN + 14, 9);
        y -= 11.5;
      }
      y -= 3;
    }
    y -= 4;
  }

  // ── Payment schedule ──
  const schedule = po.schedule ?? [];
  if (schedule.length) {
    band("Payment schedule");
    const col = { label: MARGIN, due: MARGIN + 150, percent: right - 100, amount: right };
    text("Part", col.label, 7.5, bold);
    text("Due", col.due, 7.5, bold);
    textRight("%", col.percent, 7.5, bold);
    textRight(`Amount (${cur})`, col.amount, 7.5, bold);
    y -= 12;
    for (const s of schedule) {
      const label = wrapText(s.label, regular, 9, col.due - col.label - 8);
      const due = wrapText(s.due, regular, 9, col.percent - 40 - col.due);
      ensure(11.5 * Math.max(label.length, due.length) + 4);
      textRight(s.percent, col.percent, 9);
      textRight(s.amount, col.amount, 9);
      const rowTop = y;
      for (const l of label) {
        text(l, col.label, 9);
        y -= 11.5;
      }
      const labelEnd = y;
      y = rowTop;
      for (const l of due) {
        text(l, col.due, 9);
        y -= 11.5;
      }
      y = Math.min(y, labelEnd) - 2;
    }
    y -= 6;
  }

  // ── Payment and terms ──
  const blocks: [string, string | null | undefined][] = [
    ["Payment mode", po.paymentMode],
    ["Payment terms", po.paymentTerms],
    ["Delivery terms", po.deliveryTerms],
    ["Terms and conditions", po.terms],
    ["Notes", po.notes],
  ];
  if (blocks.some(([, b]) => b)) band("Payment and terms");
  for (const [title, body] of blocks) {
    if (!body) continue;
    ensure(28);
    text(title, MARGIN, 8.5, bold, MUTED);
    y -= 12;
    for (const l of wrapText(body, regular, 9, width)) {
      ensure(12);
      text(l, MARGIN, 9);
      y -= 11.5;
    }
    y -= 6;
  }

  // ── Sign-off: the in-charge, and the vendor's acknowledgement ──
  ensure(70);
  y -= 30;
  const sigW = 190;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + sigW, y }, thickness: 0.6, color: INK });
  page.drawLine({ start: { x: right - sigW, y }, end: { x: right, y }, thickness: 0.6, color: INK });
  y -= 11;
  text(service ? "Service in-charge" : "Purchase in-charge", MARGIN, 8.5, bold);
  textRight(service ? "Service provider's acknowledgement" : "Seller's acknowledgement", right, 8.5, bold);
  y -= 10.5;
  if (po.issuedBy) text(po.issuedBy, MARGIN, 8.5);
  textRight("Signature, name and date", right, 8);

  for (const [i, p] of pdf.getPages().entries()) {
    p.drawText(pdfSafe(`${po.code} · page ${i + 1} of ${pdf.getPageCount()}`), { x: MARGIN, y: MARGIN - 12, size: 7.5, font: regular, color: MUTED });
  }
  return pdf.save();
}
