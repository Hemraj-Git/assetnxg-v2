import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildQrPdf, type PdfLabel } from "./qr-pdf";

const KEY = "0123456789abcdef0123456789abcdef";
const label = (i: number, over: Partial<PdfLabel> = {}): PdfLabel => ({
  code: `AST-${String(i).padStart(4, "0")}`,
  name: `Split AC ${i}`,
  place: "Room 204 · Block B",
  key: KEY,
  ...over,
});
// A 1 × 1 transparent PNG.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const brand = { name: "St. Mary's Institute", shortName: "SMI", logo: null };

describe("buildQrPdf", { timeout: 30_000 }, () => {
  it("puts 20 asset labels on each A4 page", async () => {
    const bytes = await buildQrPdf("asset", Array.from({ length: 21 }, (_, i) => label(i + 1)), brand, "https://smi.assetnxg.app");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("puts 4 room placards per page, with a PNG logo", async () => {
    const rooms = Array.from({ length: 5 }, (_, i) => label(i + 1, { code: `ROM-000${i + 1}`, name: `Lab ${i + 1}` }));
    const bytes = await buildQrPdf("room", rooms, { ...brand, logo: PNG }, "https://smi.assetnxg.app");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });

  it("doesn't fail on names the PDF fonts can't show, or long names, or an unknown logo", async () => {
    const odd = [
      label(1, { name: "कक्ष 204 · Lab" }),
      label(2, { name: "A very long asset name that will never fit on a five centimetre label at all" }),
    ];
    await expect(buildQrPdf("asset", odd, brand, "https://smi.assetnxg.app")).resolves.toBeInstanceOf(Uint8Array);
    await expect(
      buildQrPdf("room", odd, { ...brand, logo: new Uint8Array([0x52, 0x49, 0x46, 0x46]) }, "https://smi.assetnxg.app"),
    ).resolves.toBeInstanceOf(Uint8Array);
  });
});
