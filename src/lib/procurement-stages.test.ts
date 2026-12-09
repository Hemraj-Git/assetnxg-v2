import { describe, expect, it } from "vitest";
import { paymentStages, purchaseStages } from "./procurement-stages";

const states = (s: { state: string }[]) => s.map((x) => x.state).join(" ");

describe("purchaseStages", () => {
  it("follows the requisition before there is a PO", () => {
    expect(states(purchaseStages("draft", null))).toBe("current todo todo todo todo todo");
    expect(states(purchaseStages("submitted", null))).toBe("done current todo todo todo todo");
    expect(states(purchaseStages("selection_pending", null))).toBe("done done current todo todo todo");
    expect(states(purchaseStages("approved", null))).toBe("done done done current todo todo");
  });
  it("follows the PO once there is one", () => {
    expect(states(purchaseStages("approved", "pending_approval"))).toBe("done done done current todo todo");
    expect(states(purchaseStages("ordered", "issued"))).toBe("done done done done current todo");
    expect(states(purchaseStages("ordered", "received"))).toBe("done done done done done current");
    expect(states(purchaseStages("completed", "closed"))).toBe("done done done done done done");
  });
  it("a cancelled PO doesn't count, and a rejected request stops", () => {
    expect(states(purchaseStages("approved", "cancelled"))).toBe("done done done current todo todo");
    expect(states(purchaseStages("rejected", null))).toBe("stopped todo todo todo todo todo");
  });
});

describe("paymentStages", () => {
  it("asked → approved → paid", () => {
    expect(states(paymentStages("pending_approval"))).toBe("done current todo");
    expect(states(paymentStages("approved"))).toBe("done done current");
    expect(paymentStages("part_paid")[2].label).toBe("Part paid");
    expect(states(paymentStages("paid"))).toBe("done done done");
    expect(states(paymentStages("rejected"))).toBe("done stopped todo");
  });
});
