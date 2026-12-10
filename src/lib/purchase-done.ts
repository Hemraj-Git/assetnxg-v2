// What the purchase file says after a job done on its own page (owner,
// 10-12-2026). The address carries a key, never the text, so a link can't put
// words of its own on the screen.
export const DONE_MESSAGES = {
  request: "Saved.",
  quotation: "Quotation saved.",
  received: "Delivery recorded. Mark it received when you have checked it.",
  stocked: "Added to the inventory.",
  po: "Purchase order saved.",
  po_sent: "Sent to Accounts for approval.",
} as const;

export type DoneKey = keyof typeof DONE_MESSAGES;

export const doneMessage = (v: unknown): string | null =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(DONE_MESSAGES, v) ? DONE_MESSAGES[v as DoneKey] : null;
