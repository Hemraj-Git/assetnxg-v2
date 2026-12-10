// Writes project/canvas.json: one page per group of artboards, each in a row.
const fs = require("fs");
const path = require("path");
const P = (f) => path.join(__dirname, "project", f);
const old = JSON.parse(fs.readFileSync(P("canvas.json"), "utf8"));
const H = (f) => { const m = fs.readFileSync(P(f), "utf8").match(/"\$preview":\{"width":(\d+),"height":(\d+)\}/); return [+m[1], +m[2]]; };
const T = {
  "HODChange.dc.html": "Purchase file · the HOD changes items and approves",
  "Main.dc.html": "Purchase file · the Dean approves",
  "Quotations.dc.html": "Purchase file · the Executive collects quotations",
  "Delivery.dc.html": "Purchase file · received, to issue",
  "MarkReceived.dc.html": "Purchase file · a delivery to mark received",
  "AskPayment.dc.html": "Purchase file · the Manager asks for a payment",
  "ApprovePayment.dc.html": "Purchase file · the Dean approves a payment",
  "Payments.dc.html": "Purchase file · Accounts records a payment",
  "Requester.dc.html": "Purchase file · the requester's view",
  "RaiseRequest.dc.html": "New purchase request (requester)",
  "AddQuotation.dc.html": "Add a quotation, 5 steps (Executive)",
  "Compare.dc.html": "Compare and select (HOD)",
  "WritePO.dc.html": "Write the purchase order (Manager)",
  "RecordGoods.dc.html": "Record goods received (Executive)",
  "AddInventory.dc.html": "Add to the inventory (Executive)",
  "Home.dc.html": "Home · Procurement Manager",
  "StaffHome.dc.html": "Home · HOD, with My department",
  "HomeRoles.dc.html": "Home · tasks for every role",
  "Purchases.dc.html": "Purchases list",
  "OrdersList.dc.html": "Purchase orders list",
  "PaymentsList.dc.html": "Payments list",
  "PaymentsBulk.dc.html": "Payments · ask for several at once (Manager)",
  "RegisterList.dc.html": "Assets to register",
  "Variants.dc.html": "Journey variants and states",
  "NextSteps.dc.html": "Every Next step, by role",
  "PaymentStates.dc.html": "Payments: every state and action",
  "POTerms.dc.html": "Setup · PO terms",
  "ApprovalSteps.dc.html": "Setup · Who approves what",
  "PhoneHome.dc.html": "Phone · purchases home",
  "PhoneRequests.dc.html": "Phone · my requests",
  "PhoneNew.dc.html": "Phone · new request",
  "PhoneApprove.dc.html": "Phone · approve a purchase",
  "PhonePayApprove.dc.html": "Phone · approve a payment",
  "PhoneWorkCheck.dc.html": "Phone · check a service",
  "PhoneRegister.dc.html": "Phone · register an asset",
  "Coverage.dc.html": "Coverage: every feature and its screen",
};
const pages = [
  ["start", "Start here", ["Coverage.dc.html"]],
  ["file", "Purchase file", ["HODChange.dc.html", "Main.dc.html", "Quotations.dc.html", "Delivery.dc.html", "MarkReceived.dc.html", "AskPayment.dc.html", "ApprovePayment.dc.html", "Payments.dc.html", "Requester.dc.html"]],
  ["tasks", "Full-page tasks", ["RaiseRequest.dc.html", "AddQuotation.dc.html", "Compare.dc.html", "WritePO.dc.html", "RecordGoods.dc.html", "AddInventory.dc.html"]],
  ["lists", "Lists and home", ["Home.dc.html", "StaffHome.dc.html", "HomeRoles.dc.html", "Purchases.dc.html", "OrdersList.dc.html", "PaymentsList.dc.html", "PaymentsBulk.dc.html", "RegisterList.dc.html"]],
  ["states", "States and actions", ["Variants.dc.html", "NextSteps.dc.html", "PaymentStates.dc.html"]],
  ["setup", "Setup", ["POTerms.dc.html", "ApprovalSteps.dc.html"]],
  ["phone", "Phone", ["PhoneHome.dc.html", "PhoneRequests.dc.html", "PhoneNew.dc.html", "PhoneApprove.dc.html", "PhonePayApprove.dc.html", "PhoneWorkCheck.dc.html", "PhoneRegister.dc.html"]],
];
const heads = { start: "Start here: every current feature, and the screen that has it", file: "The purchase file: one page per purchase, at each stage", tasks: "Bigger jobs open as full pages, with Back", lists: "Home and the lists", states: "Every state and every action", setup: "Setup (Admins)", phone: "The phone" };
const fixed = new Set(["Variants.dc.html", "NextSteps.dc.html", "PaymentStates.dc.html", "HomeRoles.dc.html", "Coverage.dc.html"]);
const inter = new Set(["Compare.dc.html", "WritePO.dc.html", "PhoneWorkCheck.dc.html"]);
const boards = {}, order = [], notes = {};
for (const [id, , files] of pages) {
  let x = 0, maxX = 0;
  for (const f of files) {
    if (!fs.existsSync(P(f))) throw new Error("missing " + f);
    const [w, h] = H(f);
    boards[f] = { x, y: 0, w, h, title: T[f], page: id };
    if (w === 1440 && !fixed.has(f)) boards[f].expand = "fill";
    if (inter.has(f)) boards[f].is_interactive = true;
    order.push(f);
    maxX = x + w;
    x += w + 80;
  }
  notes["t_" + id] = { x: 0, y: -300, text: heads[id], kind: "title1", maxW: Math.max(maxX, 1440), page: id };
}
notes.why = Object.assign({}, old.notes.why, { page: "start", x: -560, y: 0 });
const idx = { v: 3, createdOnFiles: old.createdOnFiles, title: old.title, launch: { view: "canvas", page: "start" }, pages: pages.map(([id, name]) => ({ id, name })), boards, order, notes, designSystems: old.designSystems || [] };
fs.writeFileSync(P("canvas.json"), JSON.stringify(idx));
console.log("boards", order.length, "pages", pages.length);
