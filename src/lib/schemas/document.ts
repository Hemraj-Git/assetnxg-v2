import { z } from "zod";
import { DOC_TYPES, MAX_TITLE } from "@/lib/documents";
import { requiredText } from "./common";

// A document in the library (upload, or edit its title, type and links): the
// same rules in the dialog and in saveDocument; the database checks the
// file is in this client's folder.

export const documentSchema = (isNew: boolean) =>
  z
    .object({
      title: requiredText("Give the document a title.", MAX_TITLE),
      docType: z.enum(DOC_TYPES, { error: "Choose what kind of document it is." }),
      assetIds: z.array(z.string()).max(2000, "A document can be linked to up to 2,000 assets."),
      contractIds: z.array(z.string()).max(200, "A document can be linked to up to 200 contracts."),
      spareIds: z.array(z.string()).max(500, "Choose spares from the list."),
      /** New documents: the uploaded file. */
      filePath: z.string(),
      fileName: z.string(),
    })
    .superRefine((v, ctx) => {
      if (isNew && !v.filePath) ctx.addIssue({ code: "custom", path: ["filePath"], message: "Choose the file to upload." });
    });
export type DocumentValues = z.infer<ReturnType<typeof documentSchema>>;
