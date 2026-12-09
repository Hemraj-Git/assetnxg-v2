// Bot protection, server side (owner, 09-12-2026). The sign-in forms put a
// Cloudflare Turnstile token in a hidden "captcha" field (components/ui/
// captcha.tsx); Server Actions pass it to Supabase Auth, which checks it
// when CAPTCHA is on (Authentication → Attack Protection).

/** The token a form sent (undefined when there is none). */
export function captchaToken(formData: FormData): string | undefined {
  const t = String(formData.get("captcha") ?? "").trim();
  return t ? t.slice(0, 4096) : undefined;
}

/** Supabase refused the token (missing, used, or expired). */
export function isCaptchaError(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "captcha_failed" || /captcha/i.test(error.message ?? "");
}

export const CAPTCHA_MESSAGE = "We couldn't check that you're not a robot. Wait a moment, then try again.";
