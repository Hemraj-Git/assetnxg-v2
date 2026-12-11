"use client";

import { useActionState } from "react";
import { FormProvider } from "react-hook-form";
import { useNativeZodForm } from "@/components/form/use-native-zod-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NewPasswordFields } from "@/components/ui/new-password-fields";
import { setPassword, type PasswordState } from "@/lib/account-actions";
import { newPasswordSchema, type NewPasswordValues } from "@/lib/schemas/auth";

const initial: PasswordState = { error: null, success: null };

/** After an invite or reset link. React Hook Form checks the new password
 *  before the post (src/lib/schemas/auth.ts); setPassword checks again. */
export function SetPasswordForm({ email, name }: { email: string | null; name: string | null }) {
  const [state, action, pending] = useActionState(setPassword, initial);
  const { form, guard } = useNativeZodForm<NewPasswordValues>(newPasswordSchema({ email, name }), { password: "", confirm: "" }, { answer: state, after: () => ({ password: "", confirm: "" }) });

  return (
    <FormProvider {...form}>
      <form action={action} onSubmit={(e) => void guard(e)} className="flex flex-col gap-5" noValidate>
        {state.error && <Alert tone="danger" title={state.error} />}
        <NewPasswordFields email={email} name={name} />
        <Button type="submit" size="lg" className="h-11 w-full" loading={pending}>
          Set password and sign in
        </Button>
      </form>
    </FormProvider>
  );
}
