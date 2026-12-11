"use server";

import { redirect } from "next/navigation";
import { getBrand, isConsoleRequest } from "@/lib/auth";
import { CAPTCHA_MESSAGE, captchaToken, isCaptchaError } from "@/lib/captcha";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next-path";
import { guestSchema, signInSchema } from "@/lib/schemas/auth";
import { tempPasswordState } from "@/lib/temp-password";

export type SignInState = { error: string | null; email: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // Without a usable ?next=, home is the console on its address, else /admin.
  const next = safeNextPath(formData.get("next"), (await isConsoleRequest()) ? "/console" : "/admin");

  // The same rules as the form (src/lib/schemas/auth.ts).
  const checked = signInSchema.safeParse({ email, password });
  if (!checked.success) return { error: checked.error.issues[0]?.message ?? "Enter your email and password.", email };

  const supabase = await createClient({ writeCookies: true });
  const { data, error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captchaToken(formData) } });

  if (!error && data.user) {
    // A temporary password (owner, 22-11-2026): it works for 7 days, and the
    // person chooses their own before anything else.
    const { data: profile } = await supabase.from("profiles").select("must_set_password, temp_password_until").eq("id", data.user.id).maybeSingle();
    const temp = tempPasswordState(profile ? { mustSetPassword: profile.must_set_password, tempPasswordUntil: profile.temp_password_until } : null, new Date());
    if (temp === "expired") {
      await supabase.auth.signOut();
      return { error: "Your temporary password has expired. Ask your Admin to send you a new one.", email };
    }
    if (temp === "must_set") redirect("/set-password");
  }

  if (error) {
    // Same words for a wrong email or a wrong password: don't reveal which
    // accounts exist.
    const message = isCaptchaError(error)
      ? CAPTCHA_MESSAGE
      : error.code === "invalid_credentials"
        ? "The email or password is not right."
        : error.code === "email_not_confirmed"
          ? "Open the invite email and set your password first."
          : "We could not sign you in. Try again in a moment.";
    return { error: message, email };
  }

  // redirect() throws, so it must stay outside any try/catch.
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient({ writeCookies: true });
  await supabase.auth.signOut();
  redirect("/sign-in");
}

export type GuestState = { error: string | null; name: string; email: string; phone: string };

/**
 * Guest access (01, 05 gap 1): name, email and mobile. A new anonymous
 * session joins the client as a guest (each visit its own account); a staff
 * email is refused there and the session is ended. Lands on the scanned room
 * or asset when there was one, else Scan.
 */
export async function guestSignIn(_prev: GuestState, formData: FormData): Promise<GuestState> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 30);
  const back = (error: string): GuestState => ({ error, name, email, phone });
  const brand = await getBrand();
  if (!brand || brand.status !== "active") return back("This address isn't taking visitors at the moment.");
  // The same rules as the form (src/lib/schemas/auth.ts).
  const checked = guestSchema.safeParse({ name, email, phone });
  if (!checked.success) return back(checked.error.issues[0]?.message ?? "Check the details.");

  // guest_join refuses a staff email and says so; the email isn't checked
  // first, because a check anyone can call lets emails be tested one by one
  // to find who works here (09-12-2026).
  const supabase = await createClient({ writeCookies: true });
  const { error } = await supabase.auth.signInAnonymously({ options: { captchaToken: captchaToken(formData) } });
  if (error) {
    return back(
      isCaptchaError(error)
        ? CAPTCHA_MESSAGE
        : error.code === "anonymous_provider_disabled"
          ? "Guest access isn't switched on for this site yet. Ask the facility team."
          : "We could not start guest access. Try again in a moment.",
    );
  }
  const joined = await supabase.rpc("guest_join", { p_org: brand.id, p_name: name, p_email: email, p_phone: phone });
  if (joined.error) {
    await supabase.auth.signOut();
    return back(joined.error.message || "We could not start guest access. Try again in a moment.");
  }
  const next = safeNextPath(formData.get("next"), "/mobile/scan");
  redirect(next.startsWith("/qr/") || next.startsWith("/mobile") ? next : "/mobile/scan");
}
