import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown, safeHref } from "./markdown";

describe("safeHref", () => {
  it("keeps links inside the app only", () => {
    expect(safeHref("/admin/work-orders?open=0f8fad5b-d9cb-469f-a165-70867728950e")).toBe("/admin/work-orders?open=0f8fad5b-d9cb-469f-a165-70867728950e");
    expect(safeHref("https://evil.example/x")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("/admin/x\"onclick")).toBeNull();
  });
});

describe("parseInline", () => {
  it("splits bold and links; an outside link becomes plain text", () => {
    expect(parseInline("See **WO-1** and [AST-2](/admin/assets?open=a) or [x](https://x.y)")).toEqual([
      { kind: "text", text: "See " },
      { kind: "bold", text: "WO-1" },
      { kind: "text", text: " and " },
      { kind: "link", text: "AST-2", href: "/admin/assets?open=a" },
      { kind: "text", text: " or " },
      { kind: "text", text: "x" },
    ]);
  });
});

describe("parseMarkdown", () => {
  it("reads paragraphs, bullet lists and headings", () => {
    const blocks = parseMarkdown("Two jobs are overdue.\n\n- WO-1: AC\n- WO-2: lift\n\n## Next\nAsk again.");
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "list", "heading", "paragraph"]);
    expect(blocks[1].kind === "list" && blocks[1].items.length).toBe(2);
  });

  it("joins wrapped lines of one paragraph", () => {
    expect(parseMarkdown("one\ntwo")).toEqual([{ kind: "paragraph", parts: [{ kind: "text", text: "one two" }] }]);
  });
});
