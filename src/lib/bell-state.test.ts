import { describe, expect, it } from "vitest";
import { applyChange } from "./bell-state";
import type { NotificationItem } from "./notifications";

const item = (id: string, read: boolean): NotificationItem => ({
  id,
  type: "wo_assigned",
  title: id,
  body: null,
  refTable: null,
  refId: null,
  refNumber: null,
  read,
  createdAt: "2026-12-11T04:00:00Z",
});

describe("applyChange", () => {
  const state = { items: [item("a", false), item("b", false), item("c", true)], unread: 5 };

  it("marks some read and lowers the count by those that were unread", () => {
    const next = applyChange(state, { kind: "read", ids: ["a", "c"] });
    expect(next.items.map((n) => n.read)).toEqual([true, false, true]);
    expect(next.unread).toBe(4);
  });

  it("marks all read", () => {
    const next = applyChange(state, { kind: "read-all" });
    expect(next.items.every((n) => n.read)).toBe(true);
    expect(next.unread).toBe(0);
  });

  it("dismissing an unread one removes it and lowers the count; a read one leaves the count", () => {
    expect(applyChange(state, { kind: "dismiss", id: "b" })).toEqual({ items: [state.items[0], state.items[2]], unread: 4 });
    expect(applyChange(state, { kind: "dismiss", id: "c" }).unread).toBe(5);
  });

  it("never goes below zero", () => {
    expect(applyChange({ items: [item("a", false)], unread: 0 }, { kind: "read", ids: ["a"] }).unread).toBe(0);
  });
});
