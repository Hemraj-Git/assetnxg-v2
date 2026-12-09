// Procurement files (06 §B 5.4, 5.7, 5.8): quotations, acknowledgements,
// delivery notes, manuals, warranty cards, invoices, and photos of the goods
// received (owner, 27-11-2026). They live in the
// private "procurement" bucket at <organization id>/<table>/<record id>/<file>;
// only the procurement roles upload and read them; nothing is deleted.

export const PROCUREMENT_FILE_TABLES = ["quotations", "purchase_orders", "goods_receipts", "payment_requests", "po_document_checks"] as const;
export type ProcurementFileTable = (typeof PROCUREMENT_FILE_TABLES)[number];

export const PROCUREMENT_FILE_KINDS = ["quotation", "acknowledgement", "delivery_note", "manual", "warranty", "invoice", "photo", "other", "proforma", "payment_proof"] as const;
export type ProcurementFileKind = (typeof PROCUREMENT_FILE_KINDS)[number];

export const FILE_KIND_LABEL: Record<ProcurementFileKind, string> = {
  quotation: "Quotation",
  acknowledgement: "Acknowledgement",
  delivery_note: "Delivery note",
  manual: "Manual",
  warranty: "Warranty card",
  invoice: "Invoice",
  photo: "Photo of the goods",
  other: "Other",
  proforma: "Proforma invoice",
  payment_proof: "Proof of payment",
};

export const PROCUREMENT_FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export const PROCUREMENT_FILE_MAX_BYTES = 25 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A stored path this client may open: its own folder, a known table, a
 *  record id and a plain file name. */
export function isProcurementFilePath(path: unknown, orgId: string): path is string {
  if (typeof path !== "string" || path.length > 300) return false;
  const [org, table, record, file, ...rest] = path.split("/");
  return (
    rest.length === 0 &&
    org === orgId &&
    (PROCUREMENT_FILE_TABLES as readonly string[]).includes(table) &&
    UUID.test(record ?? "") &&
    /^[a-z0-9-]{1,64}\.(pdf|jpg|png|webp)$/.test(file ?? "")
  );
}

/** What's wrong with a file before it is uploaded, or null. */
export function fileProblem(file: { type: string; size: number }): string | null {
  if (!PROCUREMENT_FILE_TYPES[file.type]) return "Add a PDF or a photo (JPEG, PNG or WebP).";
  if (file.size <= 0) return "That file is empty.";
  if (file.size > PROCUREMENT_FILE_MAX_BYTES) return "That file is too large. Files can be up to 25 MB.";
  return null;
}

/** What's wrong with a photo of the goods, or null (images only). */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith("image/") || !PROCUREMENT_FILE_TYPES[file.type]) return "Add a photo (JPEG, PNG or WebP).";
  return fileProblem(file);
}

/** "1.2 MB", "340 KB". */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const procurementFileHref = (path: string) => `/procurement-file?path=${encodeURIComponent(path)}`;

/** The file kind for a document the vendor must provide, from its name
 *  ("Warranty card" → warranty), so its file is filed the same way wherever
 *  it is attached. */
export function kindForDocument(label: string): ProcurementFileKind {
  const l = label.toLowerCase();
  if (/warrant|guarantee/.test(l)) return "warranty";
  if (/manual|guide|msds|datasheet|data sheet/.test(l)) return "manual";
  if (/delivery|challan|dispatch|packing/.test(l)) return "delivery_note";
  if (/invoice|bill/.test(l)) return "invoice";
  return "other";
}
