import { describe, expect, it } from "vitest";
import { fileProblem, fileSize, isProcurementFilePath, procurementFileHref, kindForDocument } from "./procurement-files";

const org = "0f8fad5b-d9cb-469f-a165-70867728950e";
const rec = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("procurement files", () => {
  it("accepts only this client's folder, a known record and a plain file name", () => {
    expect(isProcurementFilePath(`${org}/goods_receipts/${rec}/a1b2-c3.pdf`, org)).toBe(true);
    expect(isProcurementFilePath(`${org}/quotations/${rec}/x.jpg`, org)).toBe(true);
    expect(isProcurementFilePath(`${rec}/goods_receipts/${rec}/x.pdf`, org)).toBe(false);
    expect(isProcurementFilePath(`${org}/work_orders/${rec}/x.pdf`, org)).toBe(false);
    expect(isProcurementFilePath(`${org}/goods_receipts/not-an-id/x.pdf`, org)).toBe(false);
    expect(isProcurementFilePath(`${org}/goods_receipts/${rec}/../x.pdf`, org)).toBe(false);
    expect(isProcurementFilePath(`${org}/goods_receipts/${rec}/x.exe`, org)).toBe(false);
    expect(isProcurementFilePath(`${org}/goods_receipts/${rec}/x.pdf/y`, org)).toBe(false);
    expect(isProcurementFilePath(null, org)).toBe(false);
  });

  it("checks a file before upload", () => {
    expect(fileProblem({ type: "application/pdf", size: 1000 })).toBeNull();
    expect(fileProblem({ type: "image/heic", size: 1000 })).toBe("Add a PDF or a photo (JPEG, PNG or WebP).");
    expect(fileProblem({ type: "application/pdf", size: 0 })).toBe("That file is empty.");
    expect(fileProblem({ type: "application/pdf", size: 26 * 1024 * 1024 })).toBe("That file is too large. Files can be up to 25 MB.");
  });

  it("writes sizes and links plainly", () => {
    expect(fileSize(1536)).toBe("2 KB");
    expect(fileSize(3.4 * 1024 * 1024)).toBe("3.4 MB");
    expect(procurementFileHref("a/b c")).toBe("/procurement-file?path=a%2Fb%20c");
  });
});

describe("kindForDocument", () => {
  it("files a document by its name", () => {
    expect(kindForDocument("Warranty card")).toBe("warranty");
    expect(kindForDocument("User manual")).toBe("manual");
    expect(kindForDocument("MSDS")).toBe("manual");
    expect(kindForDocument("Delivery note")).toBe("delivery_note");
    expect(kindForDocument("Tax invoice")).toBe("invoice");
    expect(kindForDocument("Test certificate")).toBe("other");
  });
});
