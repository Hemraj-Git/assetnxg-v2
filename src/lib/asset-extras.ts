import { z } from "zod";
import { daysBetween, parseDisplayDate } from "@/lib/dates";
import { firstDueProblem } from "@/lib/schedules";
import { DOC_TYPES } from "@/lib/documents";

// What the asset wizard adds with a new asset (owner, 21-11-2026): its
// warranty and extended warranty (10-12-2026), its AMC (new, or added to one
// that exists), preventive and inspection schedules, each with its own first
// due date (10-12-2026), and documents (uploaded or from the library). The
// wizard sends them as one JSON field; the server checks them here before
// the asset is created, then runs the same actions the normal screens use.

const ddmmyyyy = z.string().regex(/^\d{2}-\d{2}-\d{4}$/, "Enter dates as DD-MM-YYYY.");

const cover = (what: string) =>
  z.object({
    vendorId: z.uuid().nullable(),
    contractNo: z.string().trim().max(60, `Keep the ${what} number under 60 characters.`),
    startsOn: ddmmyyyy,
    endsOn: ddmmyyyy,
  });

export const AssetExtras = z.object({
  warranty: cover("warranty").nullable(),
  /** Starts after the warranty ends (the database refuses overlaps). */
  extended: cover("extended warranty").nullable(),
  amc: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("existing"), contractId: z.uuid("Choose the AMC from the list.") }),
      z.object({
        mode: z.literal("new"),
        kind: z.enum(["amc", "camc"]),
        vendorId: z.uuid("Choose the vendor who services it under the AMC."),
        contractNo: z.string().trim().max(60, "Keep the AMC number under 60 characters."),
        startsOn: ddmmyyyy,
        endsOn: ddmmyyyy,
        cost: z.string().trim().regex(/^(\d{1,12}(\.\d{1,2})?)?$/, "Enter the AMC cost as a number."),
        visits: z.string().trim().regex(/^(\d{1,3})?$/, "Enter the visits a year as a whole number."),
      }),
    ])
    .nullable(),
  /** Each checklist with its own first due date. */
  schedules: z
    .array(z.object({ templateId: z.uuid(), firstDue: ddmmyyyy }))
    .max(20, "Choose up to 20 checklists.")
    .refine((list) => new Set(list.map((x) => x.templateId)).size === list.length, "Each checklist can be chosen once."),
  documents: z.object({
    libraryIds: z.array(z.uuid()).max(50, "Choose up to 50 documents."),
    uploads: z
      .array(
        z.object({
          path: z.string().min(1).max(300),
          fileName: z.string().min(1).max(200),
          title: z.string().trim().min(1, "Give each uploaded document a title.").max(120, "Keep document titles under 120 characters."),
          docType: z.enum(DOC_TYPES),
        }),
      )
      .max(20, "Upload up to 20 documents here; add more from the asset's page."),
  }),
});

export type AssetExtras = z.infer<typeof AssetExtras>;

export const NO_EXTRAS: AssetExtras = { warranty: null, extended: null, amc: null, schedules: [], documents: { libraryIds: [], uploads: [] } };

/** Read and check the wizard's extras; the first problem in plain words. */
export function readExtras(raw: unknown, today: string): { extras: AssetExtras } | { error: string } {
  if (raw === null || raw === undefined || raw === "") return { extras: NO_EXTRAS };
  let data: unknown;
  try {
    data = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return { error: "Something went wrong with the form. Refresh the page and try again." };
  }
  const parsed = AssetExtras.safeParse(data);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the warranty, AMC, schedules and documents." };
  const x = parsed.data;
  const span = (what: string, from: string, to: string) => {
    const a = parseDisplayDate(from);
    const b = parseDisplayDate(to);
    if (!a || !b) return `Enter the ${what} dates as DD-MM-YYYY.`;
    if (daysBetween(a, b) < 0) return `The ${what} ends before it starts.`;
    return null;
  };
  if (x.warranty) {
    const p = span("warranty", x.warranty.startsOn, x.warranty.endsOn);
    if (p) return { error: p };
  }
  if (x.extended) {
    const p = span("extended warranty", x.extended.startsOn, x.extended.endsOn);
    if (p) return { error: p };
    const ends = x.warranty && parseDisplayDate(x.warranty.endsOn);
    const starts = parseDisplayDate(x.extended.startsOn);
    if (ends && starts && daysBetween(ends, starts) <= 0) return { error: "The extended warranty must start after the warranty ends." };
  }
  if (x.amc?.mode === "new") {
    const p = span("AMC", x.amc.startsOn, x.amc.endsOn);
    if (p) return { error: p };
  }
  for (const s of x.schedules) {
    const due = parseDisplayDate(s.firstDue);
    if (!due) return { error: "Enter each checklist's first due date as DD-MM-YYYY." };
    const p = firstDueProblem(due, today);
    if (p) return { error: p };
  }
  return { extras: x };
}
