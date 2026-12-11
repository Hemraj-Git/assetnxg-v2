import { z } from "zod";
import { passwordAcceptable } from "@/lib/password-rules";
import { maxText } from "./common";

// Sign-in, guest access, password reset and passwords: the same rules in the
// forms and in their Server Actions. These forms still post natively (the
// bot check's token travels in a hidden field), so the actions read FormData
// and check it with these schemas; Supabase Auth checks last.

const email = (message: string) => z.string().refine((v) => z.email().safeParse(v.trim().toLowerCase()).success, message);

export const signInSchema = z.object({
  email: z.string().refine((v) => v.trim().length > 0, "Enter your email.").pipe(email("Enter a valid email address.")),
  password: z.string().refine((v) => v.length > 0, "Enter your password."),
});
export type SignInValues = z.infer<typeof signInSchema>;

export const guestSchema = z.object({
  name: maxText(120, "Keep the name under 120 characters."),
  email: email("Enter a valid email address."),
  phone: z.string().refine((v) => {
    const digits = v.replace(/\D/g, "");
    return digits.length >= 6 && digits.length <= 15;
  }, "Enter your mobile number."),
});
export type GuestValues = z.infer<typeof guestSchema>;

export const resetRequestSchema = z.object({ email: email("Enter your email address.") });
export type ResetRequestValues = z.infer<typeof resetRequestSchema>;

type Person = { email?: string | null; name?: string | null };

/** A new password (after an invite or reset link): the listed points, typed twice. */
export const newPasswordSchema = (person: Person) =>
  z
    .object({ password: z.string(), confirm: z.string() })
    .superRefine((v, ctx) => {
      if (!passwordAcceptable(v.password, person)) ctx.addIssue({ code: "custom", path: ["password"], message: "The password doesn't meet all the points listed." });
      else if (v.password !== v.confirm) ctx.addIssue({ code: "custom", path: ["confirm"], message: "The two passwords don't match." });
    });
export type NewPasswordValues = z.infer<ReturnType<typeof newPasswordSchema>>;

/** Change your password: the current one, then a new one typed twice. */
export const changePasswordSchema = (person: Person) =>
  z
    .object({ current: z.string(), password: z.string(), confirm: z.string() })
    .superRefine((v, ctx) => {
      if (!v.current) ctx.addIssue({ code: "custom", path: ["current"], message: "Enter your current password." });
      if (!passwordAcceptable(v.password, person)) ctx.addIssue({ code: "custom", path: ["password"], message: "The new password doesn't meet all the points listed." });
      else if (v.password !== v.confirm) ctx.addIssue({ code: "custom", path: ["confirm"], message: "The two new passwords don't match." });
      else if (v.current && v.password === v.current) ctx.addIssue({ code: "custom", path: ["password"], message: "Choose a password different from your current one." });
    });
export type ChangePasswordValues = z.infer<ReturnType<typeof changePasswordSchema>>;
