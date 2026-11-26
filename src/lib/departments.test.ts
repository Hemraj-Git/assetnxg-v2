import { describe, expect, it } from "vitest";
import { approverForHeadless, departmentTree, departmentsWithoutHead, parentChoices, selfAndDescendants } from "./departments";

const rows = [
  { id: "w", name: "Workshop", parentId: "m" },
  { id: "a", name: "Academics", parentId: null },
  { id: "m", name: "Marine Engineering", parentId: "a" },
  { id: "n", name: "Nautical Science", parentId: "a" },
  { id: "f", name: "finance", parentId: null },
];

describe("departmentTree", () => {
  it("orders depth-first with siblings by name, ignoring case", () => {
    expect(departmentTree(rows).map((r) => [r.id, r.depth])).toEqual([
      ["a", 0],
      ["m", 1],
      ["w", 2],
      ["n", 1],
      ["f", 0],
    ]);
  });

  it("labels each with its path", () => {
    expect(departmentTree(rows).find((r) => r.id === "w")?.path).toBe("Academics › Marine Engineering › Workshop");
  });

  it("puts a department with a missing parent at the top level", () => {
    expect(departmentTree([{ id: "x", name: "Orphan", parentId: "gone" }])).toEqual([
      { id: "x", name: "Orphan", parentId: "gone", depth: 0, path: "Orphan" },
    ]);
  });

  it("never loops on bad data", () => {
    const loop = [
      { id: "p", name: "P", parentId: "q" },
      { id: "q", name: "Q", parentId: "p" },
    ];
    expect(departmentTree(loop)).toEqual([]);
  });
});

describe("selfAndDescendants / parentChoices", () => {
  it("finds a department and everything under it", () => {
    expect([...selfAndDescendants(rows, "a")].sort()).toEqual(["a", "m", "n", "w"]);
  });

  it("offers every department except itself and its own sub-departments", () => {
    expect(parentChoices(rows, "m").map((r) => r.id)).toEqual(["a", "n", "f"]);
    expect(parentChoices(rows, null)).toHaveLength(5);
  });
});

describe("departments without a head", () => {
  const tree = [
    { id: "acad", name: "Academics", parentId: null, headName: "Asha Rao" },
    { id: "mar", name: "Marine Engineering", parentId: "acad", headName: null },
    { id: "ws", name: "Workshop", parentId: "mar", headName: null },
    { id: "adm", name: "Administration", parentId: null, headName: null },
    { id: "tech", name: "Technical", parentId: null, headName: "Bala Iyer" },
  ];

  it("lists them in tree order, with who approves instead", () => {
    expect(departmentsWithoutHead(tree).map((d) => [d.path, d.goesTo])).toEqual([
      ["Academics › Marine Engineering", "Asha Rao, head of Academics"],
      ["Academics › Marine Engineering › Workshop", "Asha Rao, head of Academics"],
      ["Administration", "the Director"],
    ]);
  });

  it("goes to the Director when nothing above has a head", () => {
    expect(approverForHeadless(tree, "adm")).toBe("the Director");
  });

  it("is empty when every department has a head", () => {
    expect(departmentsWithoutHead(tree.map((d) => ({ ...d, headName: "Someone" })))).toEqual([]);
  });
});
