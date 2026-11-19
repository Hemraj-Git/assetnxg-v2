// Scanning in the field app (v1 fieldRequests): what a QR code points at,
// and the purpose of a room visit. Pure.

/** A scanned code: v2 labels (…/qr/<key>), or v1 links (…?type=room&id=…). */
export function parseScan(raw: string, origin: string): { kind: "room" | "asset" | null; ref: string } | null {
  try {
    const url = new URL(raw.trim(), origin);
    const m = /^\/qr\/([A-Za-z0-9]{16,64})\/?$/.exec(url.pathname);
    if (m) return { kind: null, ref: m[1] };
    const type = url.searchParams.get("type");
    const id = url.searchParams.get("id") || url.searchParams.get("code");
    if ((type === "room" || type === "asset") && id && /^[A-Za-z0-9-]{1,64}$/.test(id)) return { kind: type, ref: id };
  } catch {
    // not a link
  }
  return null;
}

/** Where a scan opens in the field app. */
export function scanHref(target: { kind: "room" | "asset" | null; ref: string }): string {
  const ref = encodeURIComponent(target.ref);
  return target.kind === "room" ? `/mobile/rooms/${ref}` : target.kind === "asset" ? `/mobile/assets/${ref}` : `/mobile/qr/${ref}`;
}

export const CHECK_IN_PURPOSES = ["Class / lecture", "Lab session", "Meeting", "Visit / tour", "Maintenance", "Other"] as const;

/** What is saved as the visit's purpose: the choice and the details, if
 *  any. "Other" needs the details to mean anything. */
export function checkInPurpose(choice: string, details: string): { purpose?: string; problem?: string } {
  const d = details.trim();
  if (!choice) return { problem: "Choose why you are here." };
  if (choice === "Other" && !d) return { problem: "Say what the visit is for." };
  const purpose = choice === "Other" ? d : d ? `${choice}: ${d}` : choice;
  return purpose.length > 200 ? { problem: "Keep it under 200 characters." } : { purpose };
}
