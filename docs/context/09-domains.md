# 09 · Domains and hosting (Vercel, domain registered at Hostinger)

**v1:** one Vercel project per client, each with its own subdomain added by hand (`soms.assetnxg.app`, `pms.assetnxg.app`).

**v2:** one Vercel project serves every client. The subdomain tells the app which client the request is for (`src/lib/org-slug.ts`: `soms.assetnxg.app` → organisation slug `soms`). A new client needs **no DNS or Vercel step**: create it in the console with its slug and `<slug>.assetnxg.app` works at once.

## Addresses

| Address | What |
|---|---|
| `<slug>.assetnxg.app` | A client's portal (desk `/admin`, field app `/mobile`, QR labels `/qr/<key>`) |
| `console.assetnxg.app` | The super-admin console (platform admins only) |
| `assetnxg.app`, `www.assetnxg.app` | The product site (not a client) |

Reserved labels that are never a client: `www, app, api, admin, support, status, docs, console` (`org-slug.ts` and `private.reserved_slugs()`).

## Recommended set-up (wildcard, industry standard for multi-tenant SaaS)

1. **In Vercel, on the v2 project,** add the domains `assetnxg.app`, `www.assetnxg.app`, `console.assetnxg.app` and the wildcard `*.assetnxg.app`.
2. **Point the domain's nameservers to Vercel.** A wildcard certificate is issued through a DNS check, so Vercel must run the DNS.
   - The domain stays **registered at Hostinger** (renewals, billing).
   - Only the nameservers change: Hostinger → Domains → DNS / Nameservers → `ns1.vercel-dns.com`, `ns2.vercel-dns.com`.
3. **Before switching, copy every record** from Hostinger's DNS zone into Vercel → Domains → `assetnxg.app` → DNS Records:
   - email: MX, SPF (TXT), DKIM and DMARC (Hostinger mail or whichever mail provider is used);
   - the product website's A or CNAME record, if it is hosted elsewhere;
   - the v1 records for `soms` and `pms`;
   - any verification TXT records (Google, Resend…).

   Email keeps working because only the place the records live changes. Resend's records for sending email go into Vercel DNS too.
4. **Supabase Auth** (v2 project → Authentication → URL Configuration):
   - Site URL: `https://console.assetnxg.app`;
   - Redirect URLs: `https://*.assetnxg.app/**` (and `http://*.localhost:3000/**` for local work).
5. **Env on Vercel:** the same names as `.env.example`. `DEV_ORG_SLUG` only for Preview deployments (their `*.vercel.app` address has no client subdomain).

## v1 and v2 side by side, and the cutover

- A domain added to a specific Vercel project takes priority over a wildcard. So `soms.assetnxg.app` and `pms.assetnxg.app` keep going to their v1 projects while every other subdomain goes to v2.
- **Cutover for a client** (`08-client-migration.md` step 6): remove its subdomain from the v1 project. The wildcard then sends it to v2. To roll back, add it back to v1.

## Sign-ins stay per client

Session cookies are **host-only** (set for `soms.assetnxg.app`, never for `.assetnxg.app`), so signing in to one client doesn't sign you in to another, and the console's session is separate. Don't set a cookie `domain`.

## How the app reads the address

The app reads `x-forwarded-host` first, then `host` (`src/lib/request-host.ts`). After a Server Action redirects (sign-in, saving a form), Next.js renders the next page through an internal request to its own origin. That request's `host` is the server's own address, not the client's. Reading `host` alone showed "This address is not linked to an organisation" until a refresh (fixed 23-11-2026). On Vercel the platform sets `x-forwarded-host`.

## If the nameservers can't move to Vercel (fallback)

- At Hostinger, add a wildcard CNAME `*` → `cname.vercel-dns.com`, and CNAMEs for `console` and `www`.
- Vercel can't issue a wildcard certificate this way. **Each client's subdomain must be added to the Vercel project** (each gets its own certificate).
- Do that from the console when a client is created, through the Vercel REST API (`POST /v10/projects/{project}/domains`, with a `VERCEL_TOKEN` in env, never in git). This is code still to write; it's not needed with the recommended set-up.

## Later: a client's own domain (not built)

For example `fms.college.edu`:
1. The client adds a CNAME to `cname.vercel-dns.com`.
2. We add the domain to the Vercel project (API).
3. A table `organization_domains (organization_id, host, verified_at)` maps the host to the client, checked in `getOrgSlug` before the subdomain rule.
4. Supabase Auth also needs that redirect URL.
