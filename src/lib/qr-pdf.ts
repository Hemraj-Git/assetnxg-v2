import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { LAYOUTS, cellOrigin, qrRuns, qrUrl, toSheets, type QrKind } from "@/lib/qr";

// QR sheets as a PDF (05: "QR sheets should also download as PDF"). Same
// layout as the print view (components/qr/labels.tsx), drawn in vector so
// codes stay sharp at any printer resolution. Sizes in mm on A4.

export type PdfLabel = { code: string; name: string; place: string; key: string };
export type PdfBrand = { name: string; shortName: string; logo: Uint8Array | null };

const MM = 72 / 25.4;
const A4 = { w: 210, h: 297 };
const INK = rgb(0.067, 0.067, 0.067);
const MUTED = rgb(0.333, 0.333, 0.333);
const GUIDE = rgb(0.77, 0.77, 0.77);

type Fonts = { regular: PDFFont; bold: PDFFont; mono: PDFFont };

export async function buildQrPdf(kind: QrKind, items: readonly PdfLabel[], brand: PdfBrand, origin: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${brand.name} · QR ${kind === "room" ? "room placards" : "asset labels"}`);
  pdf.setCreator("AssetNXG");
  const fonts: Fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    mono: await pdf.embedFont(StandardFonts.CourierBold),
  };
  const logo = kind === "room" && brand.logo ? await embedLogo(pdf, brand.logo) : null;

  for (const sheet of toSheets(items, kind)) {
    const page = pdf.addPage([A4.w * MM, A4.h * MM]);
    sheet.forEach((item, i) => {
      const at = cellOrigin(kind, i);
      if (kind === "room") drawPlacard(page, at, item, fonts, logo, brand.name, origin);
      else drawAssetLabel(page, at, item, fonts, brand.shortName || brand.name, origin);
    });
  }
  return pdf.save();
}

/** PNG or JPEG logos embed directly; anything else (WebP) prints the name. */
async function embedLogo(pdf: PDFDocument, bytes: Uint8Array): Promise<PDFImage | null> {
  try {
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return await pdf.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
  } catch {
    // A damaged logo prints the name instead.
  }
  return null;
}

/** The standard PDF fonts cover Western characters only; others print as "?". */
export function pdfSafeText(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

/** Text centred on cx (mm), cut with "..." to fit maxWidth (mm); yTop = the
 *  baseline, in mm from the top of the page. */
function centred(page: PDFPage, raw: string, font: PDFFont, size: number, cx: number, yTop: number, maxWidth: number, color = INK) {
  let text = pdfSafeText(font, raw);
  const fits = (t: string) => font.widthOfTextAtSize(t, size) <= maxWidth * MM;
  if (!fits(text)) {
    while (text.length > 1 && !fits(`${text}...`)) text = text.slice(0, -1);
    text = `${text.trimEnd()}...`;
  }
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: cx * MM - w / 2, y: (A4.h - yTop) * MM, size, font, color });
}

/** The QR code with its top-left at (x, y) mm, `size` mm square, 2-module quiet zone. */
function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const qr = qrRuns(text);
  const quiet = 2;
  const m = size / (qr.size + quiet * 2);
  for (const [r, c, n] of qr.runs) {
    page.drawRectangle({
      x: (x + (c + quiet) * m) * MM,
      y: (A4.h - (y + (r + quiet + 1) * m)) * MM,
      width: n * m * MM,
      // A hair taller so rows never show a white seam between them.
      height: m * MM + 0.05,
      color: INK,
    });
  }
}

function guide(page: PDFPage, x: number, y: number, w: number, h: number) {
  page.drawRectangle({
    x: x * MM,
    y: (A4.h - y - h) * MM,
    width: w * MM,
    height: h * MM,
    borderColor: GUIDE,
    borderWidth: 0.5,
    borderDashArray: [3, 3],
  });
}

function drawPlacard(
  page: PDFPage,
  at: { x: number; y: number },
  item: PdfLabel,
  f: Fonts,
  logo: PDFImage | null,
  brandName: string,
  origin: string,
) {
  const l = LAYOUTS.room;
  const cx = at.x + l.width / 2;
  guide(page, at.x, at.y, l.width, l.height);
  if (logo) {
    const scale = Math.min((70 * MM) / logo.width, (13 * MM) / logo.height);
    const w = logo.width * scale;
    const h = logo.height * scale;
    page.drawImage(logo, { x: cx * MM - w / 2, y: (A4.h - at.y - 15.5) * MM - h / 2, width: w, height: h });
  } else {
    centred(page, brandName, f.bold, 11, cx, at.y + 17.5, 87);
  }
  centred(page, item.name, f.bold, 19, cx, at.y + 34, 87);
  centred(page, item.code, f.mono, 11, cx, at.y + 40.5, 87);
  centred(page, item.place, f.regular, 9, cx, at.y + 45.5, 87, MUTED);
  drawQr(page, qrUrl(origin, item.key), cx - 31, at.y + 50, 62);
  centred(page, "Scan to report a problem", f.bold, 10, cx, at.y + 120, 87);
  centred(page, "Use your phone's camera", f.regular, 8, cx, at.y + 124.5, 87, MUTED);
}

function drawAssetLabel(page: PDFPage, at: { x: number; y: number }, item: PdfLabel, f: Fonts, brandName: string, origin: string) {
  const l = LAYOUTS.asset;
  const cx = at.x + l.width / 2;
  centred(page, brandName, f.regular, 6, cx, at.y + 4.5, 44, MUTED);
  drawQr(page, qrUrl(origin, item.key), cx - 15.5, at.y + 5.5, 31);
  centred(page, item.code, f.mono, 9, cx, at.y + 40.5, 44);
  centred(page, item.name, f.regular, 6.5, cx, at.y + 44.5, 44);
}
