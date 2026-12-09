import { describe, expect, it } from "vitest";
import { captchaToken, isCaptchaError } from "./captcha";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("bot protection (Turnstile token for Supabase Auth)", () => {
  it("reads the token the widget put in the form", () => {
    expect(captchaToken(form({ captcha: " abc.def " }))).toBe("abc.def");
    expect(captchaToken(form({ captcha: "" }))).toBeUndefined();
    expect(captchaToken(form({}))).toBeUndefined();
    expect(captchaToken(form({ captcha: "x".repeat(5000) }))?.length).toBe(4096);
  });

  it("knows when Supabase refused the token", () => {
    expect(isCaptchaError({ code: "captcha_failed", message: "captcha protection: request disallowed" })).toBe(true);
    expect(isCaptchaError({ code: null, message: "captcha verification process failed" })).toBe(true);
    expect(isCaptchaError({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe(false);
    expect(isCaptchaError(null)).toBe(false);
  });
});
