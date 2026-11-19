import { describe, expect, it } from "vitest";
import { newRequestProblems, requestSteps } from "./field-requests";

describe("newRequestProblems", () => {
  const base = { kind: "maintenance" as const, roomId: "r", roomHasEquipment: true, assetId: "", description: "", uploading: 0, failed: 0 };
  it("needs the room, the equipment when there is some, and what is wrong", () => {
    expect(newRequestProblems({ ...base, roomId: "" }).map((p) => p.field)).toEqual(["roomId", "description"]);
    expect(newRequestProblems(base).map((p) => p.field)).toEqual(["assetId", "description"]);
    expect(newRequestProblems({ ...base, kind: "housekeeping", description: "Spill" })).toEqual([]);
    expect(newRequestProblems({ ...base, assetId: "room", description: "Fan", uploading: 1 }).map((p) => p.field)).toEqual(["photos"]);
  });
});

describe("requestSteps", () => {
  const states = (s: ReturnType<typeof requestSteps>) => s.map((x) => `${x.title}:${x.state}`);
  it("follows the request from raised to resolved", () => {
    expect(states(requestSteps({ status: "open", hasJob: false, jobCode: null, closeReason: null }))).toEqual([
      "Raised:done", "Handed to the team:current", "Being worked on:upcoming", "Resolved:upcoming",
    ]);
    expect(states(requestSteps({ status: "open", hasJob: true, jobCode: null, closeReason: null }))).toEqual([
      "Raised:done", "Handed to the team:done", "Being worked on:upcoming", "Resolved:upcoming",
    ]);
    expect(states(requestSteps({ status: "in_progress", hasJob: true, jobCode: "WO-CR-2026-0004", closeReason: null }))).toEqual([
      "Raised:done", "Handed to the team:done", "Being worked on:current", "Resolved:upcoming",
    ]);
    expect(states(requestSteps({ status: "resolved", hasJob: true, jobCode: "WO-CR-2026-0004", closeReason: null }))).toEqual([
      "Raised:done", "Handed to the team:done", "Being worked on:done", "Resolved:done",
    ]);
  });
  it("a closed request says why", () => {
    const s = requestSteps({ status: "closed", hasJob: false, jobCode: null, closeReason: "Duplicate of SR-2026-0003" });
    expect(states(s)).toEqual(["Raised:done", "Handed to the team:done", "Closed:done"]);
    expect(s.at(-1)?.detail).toBe("Duplicate of SR-2026-0003");
  });
});
