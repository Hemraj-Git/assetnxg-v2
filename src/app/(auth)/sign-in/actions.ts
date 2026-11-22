"use server";

import { redirect } from "next/navigation";
import { getBrand, isConsoleRequest } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next-path";
import { tempPasswordState } from "@/lib/temp-password";

export type SignInState = { error: string | null; email: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // Without a usable ?next=, home is the console on its address, else /admin.
  const next = safeNextPath(formData.get("next"), (await isConsoleRequest()) ? "/console" : "/admin");

  if (!email || !password) {
    return { error: "Enter your email and password.", email };
  }

  const supabase = await createClient({ writeCookies: true });
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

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
    const message =
      error.code === "invalid_credentials"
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
 * Guest access (01, 05 gap 1): name, email and mobile. A staff email is
 * refused before any session starts; then a new anonymous session joins the
 * client as a guest (each visit its own account). Lands on the scanned room
 * or asset when there was one, else Scan.
 */
export async function guestSignIn(_prev: GuestState, formData: FormData): Promise<GuestState> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 30);
  const back = (error: string): GuestState => ({ error, name, email, phone });
  const brand = await getBrand();
  if (!brand || brand.status !== "active") return back("This address isn't taking visitors at the moment.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return back("Enter a valid email address.");
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6 || digits.length > 15) return back("Enter your mobile number.");

  const supabase = await createClient({ writeCookies: true });
  const allowed = await supabase.rpc("guest_email_allowed", { p_slug: brand.slug, p_email: email });
  if (allowed.error) return back("We could not start guest access. Try again in a moment.");
  if (allowed.data === false) return back("This email belongs to a staff account. Use Staff sign in with your password instead.");

  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    return back(
      error.code === "anonymous_provider_disabled"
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
