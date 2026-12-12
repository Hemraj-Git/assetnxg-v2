"use client";

import { useEffect, useRef, type FormEvent } from "react";
import type { DefaultValues, FieldValues, Path } from "react-hook-form";
import type { z } from "zod";
import { useZodForm } from "./use-zod-form";

/**
 * React Hook Form for a form that still posts natively to its Server Action
 * (sign-in, guest access, password reset and change: the bot check's token
 * travels in a hidden field, and the post works before the page's script
 * has loaded). The fields are registered under their form names, so the
 * posted FormData is the same.
 *
 * `guard` runs the schema on what the form is about to post (its FormData,
 * so a browser's autofill is seen too) and stops the post, showing each
 * field's problem, when something is wrong. Put it first in the form's
 * onSubmit (before the bot-check gate).
 *
 * React empties a natively posted form after each answer from the server;
 * `answer` (the action's state) and `after` put the form's values back in
 * step then (e.g. the email typed, an empty password).
 */
export function useNativeZodForm<T extends FieldValues>(
  schema: z.ZodType<T, T>,
  defaultValues: DefaultValues<T>,
  sync?: { answer: unknown; after: () => DefaultValues<T> },
) {
  const form = useZodForm<T>(schema, defaultValues);

  const after = useRef(sync?.after);
  useEffect(() => {
    after.current = sync?.after;
  });
  const first = useRef(true);
  const answer = sync?.answer;
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const values = after.current?.();
    if (values) form.reset(values);
  }, [answer, form]);

  function guard(e: FormEvent<HTMLFormElement>): boolean {
    const posted = new FormData(e.currentTarget);
    const current = form.getValues();
    const values = Object.fromEntries(Object.keys(current).map((k) => [k, String(posted.get(k) ?? "")])) as T;
    const result = schema.safeParse(values);
    form.clearErrors();
    if (result.success) return true;
    e.preventDefault();
    // What the browser filled in counts as typed.
    for (const [k, v] of Object.entries(values)) form.setValue(k as Path<T>, v as never);
    const seen = new Set<string>();
    for (const issue of result.error.issues) {
      const name = issue.path.join(".");
      if (!name || seen.has(name)) continue;
      seen.add(name);
      form.setError(name as Path<T>, { type: "custom", message: issue.message }, { shouldFocus: seen.size === 1 });
    }
    return false;
  }
  return { form, guard };
}
