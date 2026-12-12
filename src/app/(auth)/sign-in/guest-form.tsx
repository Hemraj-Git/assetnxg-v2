"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Captcha, useCaptchaGate } from "@/components/ui/captcha";
import { inputClass } from "@/components/ui/field";
import { useNativeZodForm } from "@/components/form/use-native-zod-form";
import { guestSchema, type GuestValues } from "@/lib/schemas/auth";
import { cn } from "cn";
import { guestSignIn, type GuestState } from "./actions";

const initial: GuestState = { error: null, name: "", email: "", phone: "" };

/** Staff sign in or Guest access (05 gap 1: the canvas showed staff only). */
export function AccessTabs({ staff, guest }: { staff: ReactNode; guest: ReactNode }) {
  const [tab, setTab] = useState<"staff" | "guest">("staff");
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="How you sign in" className="grid grid-cols-2 gap-1 rounded-md border border-border bg-sunken p-1">
        {(["staff", "guest"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("h-9 rounded-sm text-[13.5px] font-medium", tab === t ? "bg-surface text-text shadow-1" : "text-text-2 hover:text-text")}
          >
            {t === "staff" ? "Staff sign in" : "Guest access"}
          </button>
        ))}
      </div>
      <div role="tabpanel">{tab === "staff" ? staff : guest}</div>
    </div>
  );
}

export function GuestForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(guestSignIn, initial);
  const gate = useCaptchaGate();
  // React Hook Form checks the fields before the post (src/lib/schemas/auth.ts).
  const { form, guard } = useNativeZodForm<GuestValues>(guestSchema, { name: state.name, email: state.email, phone: state.phone }, { answer: state, after: () => ({ name: state.name, email: state.email, phone: state.phone }) });
  const field = (id: keyof GuestValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => {
    const error = form.formState.errors[id]?.message;
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-[13px] leading-[18px] font-medium">
          {label}
        </label>
        <input id={id} className={`${inputClass} h-11`} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...props} {...form.register(id)} />
        {error && (
          <p id={`${id}-error`} className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">
            {error}
          </p>
        )}
      </div>
    );
  };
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
      <p className="text-small text-text-2">For visitors: report a problem or check in to a room. No password needed.</p>
      {state.error && <Alert tone="danger" title={state.error} />}
      {field("name", "Full name", { autoComplete: "name", maxLength: 120 })}
      {field("email", "Email", { type: "email", autoComplete: "email", required: true, maxLength: 200 })}
      {field("phone", "Mobile number", { type: "tel", inputMode: "tel", autoComplete: "tel", required: true, maxLength: 30 })}
      <Captcha action="guest" resetKey={state} onReady={gate.onReady} waiting={gate.waiting} />
      <Button type="submit" size="lg" className="h-11 w-full" loading={pending || gate.waiting}>
        Continue as a guest
      </Button>
      <p className="text-xs text-text-3">Coming back? Use the same email to see your earlier requests.</p>
    </form>
  );
}
