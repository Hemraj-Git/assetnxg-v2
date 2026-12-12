import { z } from "zod";
import { isValidOrgSlug } from "@/lib/org-slug";
import { requiredText } from "./common";

// The super-admin console: a client's details, a new client, modules, Admins.
// The same rules in the forms and in the console's actions; the platform_*
// database functions check again.

const email = (message: string) => z.string().refine((v) => z.email().safeParse(v.trim().toLowerCase()).success, message);

export const clientDetailsSchema = z.object({
  name: requiredText("Enter the client's name.", 120),
  shortName: requiredText("Enter a short name.", 20),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, "Choose a language and region."),
  currency: z.string().regex(/^[A-Za-z]{3}$/, "Choose a currency."),
  timeZone: z.string().min(1, "Choose a time zone."),
});
export type ClientDetailsValues = z.infer<typeof clientDetailsSchema>;

export const newClientSchema = clientDetailsSchema.extend({
  slug: z.string().refine((v) => isValidOrgSlug(v.trim().toLowerCase()), "Use up to 40 lower-case letters, digits and hyphens for the address (not www, admin, console…)."),
  modules: z.array(z.string()),
  adminEmail: z.string().refine((v) => !v.trim() || z.email().safeParse(v.trim().toLowerCase()).success, "Enter a valid email address."),
});
export type NewClientValues = z.infer<typeof newClientSchema>;

export const modulesSchema = z.object({ modules: z.array(z.string()) });
export type ModulesValues = z.infer<typeof modulesSchema>;

export const inviteAdminSchema = z.object({ email: email("Enter a valid email address.") });
export type InviteAdminValues = z.infer<typeof inviteAdminSchema>;
