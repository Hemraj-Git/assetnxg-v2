import { describe, expect, it } from "vitest";
import { staffTiles, type DashInput, type DashRequisition } from "@/lib/procurement-dashboard";
import { departmentsUnder, parseRequisitionView } from "./requisitions-table";

describe("the view of the requisitions list", () => {
  it("starts where the person works, and follows the address", () => {
    expect(parseRequisitionView(undefined)).toBe("waiting");
    expect(parseRequisitionView(undefined, "mine")).toBe("mine");
    expect(parseRequisitionView("waiting", "mine")).toBe("waiting");
    expect(parseRequisitionView("all", "mine")).toBe("all");
    expect(parseRequisitionView("nonsense", "mine")).toBe("mine");
  });
});

describe("my department", () => {
  const d = (id: string, parent_id: string | null, head_user_id: string | null) => ({ id, parent_id, head_user_id });
  const all = [d("lab", "physics", null), d("academics", null, "principal"), d("physics", "academics", "hod"), d("admin", null, "other")];
  it("is the departments a person heads and everything under them", () => {
    expect([...departmentsUnder(all, "hod")].sort()).toEqual(["lab", "physics"]);
    expect([...departmentsUnder(all, "principal")].sort()).toEqual(["academics", "lab", "physics"]);
    expect(departmentsUnder(all, "faculty").size).toBe(0);
  });
  it("ends even if two departments are set under each other", () => {
    expect([...departmentsUnder([d("a", "b", "me"), d("b", "a", null)], "me")].sort()).toEqual(["a", "b"]);
  });
});

describe("a staff member's own requests", () => {
  it("counts only theirs", () => {
    const r = (requesterId: string, status: DashRequisition["status"]) => ({ id: `${requesterId}${status}`, requesterId, status }) as DashRequisition;
    const input = { me: "me", requisitions: [r("me", "submitted"), r("me", "ordered"), r("me", "returned"), r("me", "draft"), r("me", "completed"), r("other", "ordered"), r("other", "draft")] } as unknown as DashInput;
    expect(staffTiles(input).map((t) => [t.key, t.count])).toEqual([
      ["mine-open", 2],
      ["mine-ordered", 1],
      ["mine-back", 1],
      ["mine-draft", 1],
    ]);
  });
});
