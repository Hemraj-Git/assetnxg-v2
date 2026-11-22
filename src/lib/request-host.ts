// The address (host) this request was made to, e.g. soms.assetnxg.app.
//
// Read x-forwarded-host first, then host. The `host` header alone is not
// enough: after a Server Action redirects (sign-in, "Add asset"…), Next.js
// renders the new page through an internal fetch to its own origin
// (http://localhost:3000), and Node's fetch replaces `host` with that origin.
// The address the person used survives only in x-forwarded-host, which
// Next.js sets on every incoming request and forwards on that fetch. On
// Vercel the platform sets x-forwarded-host itself.
//
// Self-hosted, Next.js only fills x-forwarded-host when it is missing, so a
// client could send its own. That can only pick a client the signed-in login
// already belongs to: membership, RLS and host-only cookies still apply.

type HeaderReader = { get(name: string): string | null };

/** The request's host name with port ("soms.localhost:3000"), or null. */
export function requestHost(h: HeaderReader): string | null {
  const forwarded = h.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const host = h.get("host")?.trim();
  return host || null;
}
