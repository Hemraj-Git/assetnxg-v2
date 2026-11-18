import type { CSSProperties } from "react";
import { LAYOUTS, qrPath, qrRuns, qrUrl, type QrKind } from "@/lib/qr";

// Printed QR labels (02 "QR codes"; canvas QR print wizard). Sized in
// millimetres for true A4 sheets; always black on white, whatever the
// screen theme. The PDF route draws the same layout.

export type LabelData = { code: string; name: string; place: string; key: string };
export type LabelBrand = { name: string; shortName: string; logoUrl: string | null };

const INK = "#111111";
const MUTED = "#555555";

export function QrSvg({ text, sizeMm, title }: { text: string; sizeMm: number; title?: string }) {
  const qr = qrRuns(text);
  const quiet = 2;
  const box = qr.size + quiet * 2;
  return (
    <svg
      viewBox={`0 0 ${box} ${box}`}
      width={`${sizeMm}mm`}
      height={`${sizeMm}mm`}
      role="img"
      aria-label={title ?? "QR code"}
      shapeRendering="crispEdges"
      style={{ display: "block", background: "#ffffff" }}
    >
      <path d={qrPath(qr, quiet)} fill={INK} />
    </svg>
  );
}

const ellipsis: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" };

/** Room placard: A6, four to an A4 sheet. */
export function RoomPlacard({ item, brand, origin }: { item: LabelData; brand: LabelBrand; origin: string }) {
  const l = LAYOUTS.room;
  return (
    <div
      style={{
        width: `${l.width}mm`,
        height: `${l.height}mm`,
        boxSizing: "border-box",
        padding: "9mm 9mm 7mm",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        color: INK,
        background: "#ffffff",
        outline: "0.2mm dashed #c4c4c4",
        outlineOffset: "-0.1mm",
      }}
    >
      <div style={{ height: "13mm", display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}>
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- client logo from Supabase Storage, printed as is
          <img src={brand.logoUrl} alt={brand.name} style={{ maxHeight: "13mm", maxWidth: "70mm", objectFit: "contain" }} />
        ) : (
          <span style={{ fontSize: "11pt", fontWeight: 600, ...ellipsis }}>{brand.name}</span>
        )}
      </div>
      <div style={{ marginTop: "5mm", fontSize: "19pt", fontWeight: 700, lineHeight: 1.15, ...ellipsis }}>{item.name}</div>
      <div style={{ marginTop: "1.5mm", fontFamily: "var(--font-plex-mono), monospace", fontSize: "11pt", fontWeight: 600 }}>{item.code}</div>
      <div style={{ marginTop: "1mm", fontSize: "9pt", color: MUTED, ...ellipsis }}>{item.place}</div>
      <div style={{ marginTop: "5mm" }}>
        <QrSvg text={qrUrl(origin, item.key)} sizeMm={62} title={`QR code for ${item.code}`} />
      </div>
      <div style={{ marginTop: "4mm", fontSize: "10pt", fontWeight: 600 }}>Scan to report a problem</div>
      <div style={{ marginTop: "0.8mm", fontSize: "8pt", color: MUTED }}>Use your phone&apos;s camera</div>
    </div>
  );
}

/** Asset label: 5 × 5 cm, twenty to an A4 sheet. */
export function AssetLabel({ item, brand, origin }: { item: LabelData; brand: LabelBrand; origin: string }) {
  const l = LAYOUTS.asset;
  return (
    <div
      style={{
        width: `${l.width}mm`,
        height: `${l.height}mm`,
        boxSizing: "border-box",
        padding: "2.5mm 3mm",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        color: INK,
        background: "#ffffff",
        outline: "0.2mm dashed #c4c4c4",
        outlineOffset: "-0.1mm",
      }}
    >
      <div style={{ fontSize: "6pt", color: MUTED, ...ellipsis }}>{brand.shortName || brand.name}</div>
      <div style={{ marginTop: "0.8mm" }}>
        <QrSvg text={qrUrl(origin, item.key)} sizeMm={31} title={`QR code for ${item.code}`} />
      </div>
      <div style={{ marginTop: "1mm", fontFamily: "var(--font-plex-mono), monospace", fontSize: "9pt", fontWeight: 700 }}>{item.code}</div>
      <div style={{ marginTop: "0.4mm", fontSize: "6.5pt", ...ellipsis }}>{item.name}</div>
    </div>
  );
}

/** One A4 sheet of labels, placed on the layout's grid. */
export function LabelSheet({
  kind,
  items,
  brand,
  origin,
}: {
  kind: QrKind;
  items: LabelData[];
  brand: LabelBrand;
  origin: string;
}) {
  const l = LAYOUTS[kind];
  return (
    <section
      className="qr-sheet"
      style={{
        width: "210mm",
        height: "297mm",
        boxSizing: "border-box",
        padding: `${l.marginY}mm ${l.marginX}mm`,
        background: "#ffffff",
        display: "grid",
        gridTemplateColumns: `repeat(${l.cols}, ${l.width}mm)`,
        gridAutoRows: `${l.height}mm`,
        alignContent: "start",
      }}
    >
      {items.map((item) =>
        kind === "room" ? (
          <RoomPlacard key={item.code} item={item} brand={brand} origin={origin} />
        ) : (
          <AssetLabel key={item.code} item={item} brand={brand} origin={origin} />
        ),
      )}
    </section>
  );
}
