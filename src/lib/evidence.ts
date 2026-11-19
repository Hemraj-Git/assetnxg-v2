// Evidence photos (03 §11: uploads by signed-in people only, into their
// client's folder; no deletes through the API). Files live in the private
// "evidence" bucket at <organization id>/<table>/<record id>/<file>.

export const EVIDENCE_TABLES = ["work_orders", "inspections", "outside_repairs", "service_requests"] as const;
export type EvidenceTable = (typeof EVIDENCE_TABLES)[number];

export const EVIDENCE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A stored path this client may show: its own folder, a known table, a
 *  record id and a plain file name. */
export function isEvidencePath(path: unknown, orgId: string): path is string {
  if (typeof path !== "string" || path.length > 300) return false;
  const [org, table, record, file, ...rest] = path.split("/");
  return (
    rest.length === 0 &&
    org === orgId &&
    (EVIDENCE_TABLES as readonly string[]).includes(table) &&
    UUID.test(record ?? "") &&
    /^[a-z0-9-]{1,64}\.(jpg|png|webp)$/.test(file ?? "")
  );
}

/** Where the browser shows a stored photo (a signed link, behind the session). */
export const evidenceSrc = (path: string | null | undefined) => (path ? `/evidence?path=${encodeURIComponent(path)}` : undefined);
