"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useNativeZodForm } from "@/components/form/use-native-zod-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Captcha, useCaptchaGate } from "@/components/ui/captcha";
import { inputClass } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { signInSchema, type SignInValues } from "@/lib/schemas/auth";
import { signIn, type SignInState } from "./actions";

const initial: SignInState = { error: null, email: "" };

// Canvas · Sign-in › login: 44px fields, show password, Caps Lock warning,
// "Forgot password?" beside the label, error as an alert at the top. React
// Hook Form checks the fields before the post (src/lib/schemas/auth.ts); the
// post itself stays native, with the bot check's token.
export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, initial);
  const gate = useCaptchaGate();
  const { form, guard } = useNativeZodForm<SignInValues>(signInSchema, { email: state.email, password: "" }, { answer: state, after: () => ({ email: state.email, password: "" }) });
  const emailError = form.formState.errors.email?.message;
  const passwordError = form.formState.errors.password?.message;
  const errorId = "sign-in-error";

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (guard(e)) gate.onSubmit(e);
      }}
      className="flex flex-col gap-5"
      noValidate
    >
      <input type="hidden" name="next" value={next} />

      {state.error && <Alert tone="danger" id={errorId} title={state.error} />}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-[13px] leading-[18px] font-medium">
          Email
        </label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          required
          aria-invalid={!!state.error || !!emailError || undefined}
          aria-describedby={state.error ? errorId : emailError ? "email-error" : undefined}
          className={`${inputClass} h-11`}
          {...form.register("email")}
        />
        {emailError && (
            <p id="email-error" className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">
              {emailError}
            </p>
          )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="password" className="text-[13px] leading-[18px] font-medium">
            Password
          </label>
          <Link href="/forgot-password" className="text-small">
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          required
          aria-invalid={!!state.error || !!passwordError || undefined}
          describedBy={state.error ? errorId : passwordError ? "password-error" : undefined}
          {...form.register("password")}
        />
        {passwordError && (
            <p id="password-error" className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">
              {passwordError}
            </p>
          )}
      </div>

      <Captcha action="sign_in" resetKey={state} onReady={gate.onReady} waiting={gate.waiting} />
      <Button type="submit" size="lg" className="h-11 w-full" loading={pending || gate.waiting}>
        Sign in
      </Button>
    </form>
  );
}
