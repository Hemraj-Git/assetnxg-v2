import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildPoPdf, pdfSafe, wrapText } from "./po-pdf";

describe("pdfSafe", () => {
  it("keeps what the standard fonts can draw and replaces the rest", () => {
    expect(pdfSafe("₹ 2,860.00 · Café – “ok”")).toBe("Rs. 2,860.00 · Café – “ok”");
    expect(pdfSafe("नमस्ते AC")).toBe("?????? AC");
    expect(pdfSafe("A → B\r\nnext")).toBe("A - B\nnext");
  });
});

describe("wrapText", () => {
  it("wraps words to the width and cuts a word that is too long", async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    const lines = wrapText("Delivery within the date. Payment thirty days after receipt.", font, 10, 120);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(font.widthOfTextAtSize(l, 10)) .toBeLessThanOrEqual(120);
    expect(wrapText("x".repeat(80), font, 10, 50).every((l) => font.widthOfTextAtSize(l, 10) <= 50)).toBe(true);
    expect(wrapText("one\n\ntwo", font, 10, 200)).toEqual(["one", "", "two"]);
  });
});

describe("buildPoPdf", () => {
  it("makes a PDF, even with text the fonts can't draw", async () => {
    const bytes = await buildPoPdf({
      org: { name: "School of Maritime Studies", currency: "INR" },
      code: "PO-2026-0001",
      date: "20-11-2026",
      status: "Issued",
      requisitionCode: "REQ-2026-0001",
      quotationCode: "QUO-2026-0002",
      department: "Workshop",
      vendor: { name: "Alpha Tools", contactPerson: "R. Shah", phone: "98765 43210", email: "sales@alpha.invalid", address: "12 Dock Road, Mumbai" },
      deliverTo: "Stores, Block A",
      deliverBy: "30-11-2026",
      lines: Array.from({ length: 40 }, (_, i) => ({
        lineNo: i + 1,
        description: `Item ${i + 1} — drill ₹ नया`,
        specs: "13 mm, with case",
        quantity: "2",
        unit: "nos",
        unitPrice: "1,000.00",
        taxPercent: "18",
        lineTotal: "2,000.00",
      })),
      subtotal: "80,000.00",
      tax: "14,400.00",
      total: "94,400.00",
      schedule: [
        { label: "Advance", percent: "30", amount: "28,320.00", due: "In advance, before delivery" },
        { label: "After everything is received", percent: "70", amount: "66,080.00", due: "After everything is received, within 15 days" },
      ],
      terms: "Delivery within the date.\nPayment 30 days after receipt.",
      notes: null,
      issuedBy: "Asha Rao",
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
  }, 30000);
});
