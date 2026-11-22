import { passwordAcceptable } from "@/lib/password-rules";

// Temporary passwords for new people (owner, 22-11-2026): made here, set on
// the account by Supabase Auth, emailed (or shown once to the Admin). They
// work for 7 days and must be replaced at the first sign-in.

export const TEMP_PASSWORD_DAYS = 7;

// No look-alikes (0/O, 1/l/I) so it can be read out or typed from a phone.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const DIGIT = "23456789";
const SYMBOL = "#$%&*+-=?@";
const ALL = UPPER + LOWER + DIGIT + SYMBOL;

function pick(set: string, n: number): string[] {
  const bytes = new Uint32Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => set[b % set.length]);
}

function shuffle(chars: string[]): string[] {
  const out = [...chars];
  const r = new Uint32Array(out.length);
  crypto.getRandomValues(r);
  for (let i = out.length - 1; i > 0; i--) {
    const j = r[i] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 14 characters with every kind the password rules ask for, not containing
 *  the person's name or email. */
export function makeTempPassword(person: { email?: string | null; name?: string | null } = {}): string {
  for (;;) {
    const chars = shuffle([...pick(UPPER, 2), ...pick(LOWER, 4), ...pick(DIGIT, 3), ...pick(SYMBOL, 2), ...pick(ALL, 3)]);
    const password = chars.join("");
    if (passwordAcceptable(password, person)) return password;
  }
}

export type TempPasswordState = "none" | "must_set" | "expired";

/** Whether the person is signing in with a temporary password, and whether
 *  it still works. */
export function tempPasswordState(profile: { mustSetPassword: boolean; tempPasswordUntil: string | null } | null, now: Date): TempPasswordState {
  if (!profile?.mustSetPassword) return "none";
  if (profile.tempPasswordUntil && new Date(profile.tempPasswordUntil).getTime() < now.getTime()) return "expired";
  return "must_set";
}

/** What the Admin sees once, in a modal, after an account is made or given
 *  a new temporary password (owner, 22-11-2026). */
export type AccountDetails = {
  kind: "created" | "renewed";
  orgName: string;
  name: string | null;
  email: string;
  phone: string | null;
  /** Plain role names, e.g. "Admin, Technician". */
  roles: string | null;
  department: string | null;
  tempPassword: string;
  /** DD-MM-YYYY, in the client's time zone. */
  validUntil: string;
  signInUrl: string;
  emailed: boolean;
};

/** The details as plain text, for "Copy all" (to paste in a private message). */
export function accountDetailsText(a: AccountDetails): string {
  return [
    `${a.orgName}: your AssetNXG sign-in details`,
    a.name ? `Name: ${a.name}` : null,
    `Sign in at: ${a.signInUrl}`,
    `Email: ${a.email}`,
    `Temporary password: ${a.tempPassword}`,
    `Works until: ${a.validUntil}`,
    "You'll choose your own password when you first sign in.",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}
