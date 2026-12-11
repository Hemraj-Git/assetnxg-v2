"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type DefaultValues, type FieldValues, type UseFormProps } from "react-hook-form";
import type { z } from "zod";

/**
 * React Hook Form with a Zod schema (CLAUDE.md, Architecture: forms). A
 * field's error shows once the person has left it, then updates as they type
 * ("onTouched"); pressing Save or Continue checks everything. The Server
 * Action still checks again, and the database last.
 */
export function useZodForm<TIn extends FieldValues, TOut extends FieldValues = TIn>(
  schema: z.ZodType<TOut, TIn>,
  defaultValues: DefaultValues<TIn>,
  options: Omit<UseFormProps<TIn, unknown, TOut>, "resolver" | "defaultValues"> = {},
) {
  return useForm<TIn, unknown, TOut>({
    // The resolver's generics don't follow ZodType<TOut, TIn> exactly.
    resolver: zodResolver(schema as never) as never,
    defaultValues,
    mode: "onTouched",
    ...options,
  });
}
