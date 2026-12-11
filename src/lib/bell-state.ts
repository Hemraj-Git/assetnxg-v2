import type { BellData } from "@/lib/query/shell";

// How the bell changes when someone marks read or dismisses: applied at once
// in the browser (TanStack Query cache) while the Server Action saves.

export type BellChange = { kind: "read"; ids: string[] } | { kind: "read-all" } | { kind: "dismiss"; id: string };

export function applyChange(state: BellData, change: BellChange): BellData {
  if (change.kind === "read-all") {
    return { items: state.items.map((n) => ({ ...n, read: true })), unread: 0 };
  }
  if (change.kind === "read") {
    const hits = state.items.filter((n) => !n.read && change.ids.includes(n.id)).length;
    return {
      items: state.items.map((n) => (change.ids.includes(n.id) ? { ...n, read: true } : n)),
      unread: Math.max(0, state.unread - hits),
    };
  }
  const gone = state.items.find((n) => n.id === change.id);
  return {
    items: state.items.filter((n) => n.id !== change.id),
    unread: Math.max(0, state.unread - (gone && !gone.read ? 1 : 0)),
  };
}
