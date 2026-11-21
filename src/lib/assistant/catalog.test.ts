import { describe, expect, it } from "vitest";
import { PAYLOAD, actionLines, applyEdits } from "./catalog";

const room = "0f8fad5b-d9cb-469f-a165-70867728950e";
const sr = { kind: "maintenance", roomId: room, roomLabel: "Lab 204, Block A", assetId: null, assetLabel: null, title: "AC leak", description: "Water dripping", priority: "high" };

describe("proposed actions", () => {
  it("checks the details of each kind", () => {
    expect(PAYLOAD.service_request.safeParse(sr).success).toBe(true);
    expect(PAYLOAD.service_request.safeParse({ ...sr, description: " " }).success).toBe(false);
    expect(PAYLOAD.work_order.safeParse({ kind: "corrective", title: "Fix", assetId: null, assetLabel: null, roomId: room, roomLabel: "x", priority: "low", due: "2026-11-30", assigneeId: null, assigneeName: null, issue: "", instructions: "" }).success).toBe(false);
  });

  it("lets the card change only the plain fields", () => {
    const edited = applyEdits("service_request", sr, { title: " Leak in 204 ", roomId: "someone-else" }) as typeof sr;
    expect(edited.title).toBe("Leak in 204");
    expect(edited.roomId).toBe(room);
  });

  it("shows what will be made, in plain words", () => {
    const lines = actionLines("service_request", sr);
    expect(lines.find((l) => l.label === "Room")?.value).toBe("Lab 204, Block A");
    expect(lines.find((l) => l.label === "Equipment")?.value).toBe("—");
    expect(lines.find((l) => l.label === "Priority")?.value).toBe("High");
  });
});
