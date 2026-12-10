// Builds the AssetNXG data-collection workbook a client fills in (assets + master data).
const ExcelJS = require("exceljs");
const OUT = process.argv[2];
const F = "Arial";
const BLUE = "FF1D4ED8", INK = "FF0F172A", GREY = "FF475569";
const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const EX_FILL = fill("FFEEF1F5"), IN_FILL = fill("FFFFF8D6"), HEAD_FILL = fill(BLUE), AUTO_FILL = fill("FFE7EBF0");
const side = { style: "thin", color: { argb: "FFDCE1E8" } };
const BOX = { top: side, left: side, bottom: side, right: side };
const FIRST = 4, LAST = 503, A_LAST = 3002;
const DATE_FMT = "dd-mm-yyyy";
const L = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const toDate = (s) => { const [d, m, y] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };

const wb = new ExcelJS.Workbook();
wb.creator = "AssetNXG";
wb.calcProperties.fullCalcOnLoad = true;

const LISTS = {
  "Asset status": ["Operational", "Under maintenance", "In storage", "Retired"],
  "Priority": ["Critical", "High", "Medium", "Low"],
  "Yes or no": ["Yes", "No"],
  "Role": ["Admin", "Faculty", "Technician", "Housekeeping", "Procurement Manager", "Procurement Executive", "Accounts", "Dean", "Director"],
  "Contract type": ["Warranty", "Extended warranty", "AMC", "CAMC"],
  "Checklist kind": ["Preventive maintenance", "Inspection"],
  "How often": ["Weekly", "Monthly", "Quarterly", "Half-yearly", "Yearly"],
  "Answer type": ["Tick", "Pass or fail", "Yes or no", "Number", "Text"],
  "Account type": ["Savings", "Current", "Overdraft", "Cash credit"],
  "Room type": ["Classroom", "Laboratory", "Office", "Staff room", "Store room", "Washroom", "Conference room", "Library", "Workshop", "Hostel room", "Kitchen", "Cafeteria", "Common area", "Auditorium"],
};
const LREF = {};
Object.entries(LISTS).forEach(([name, vals], i) => { LREF[name] = `Lists!$${L(i + 1)}$2:$${L(i + 1)}$${vals.length + 1}`; });

const CAMPUS = `Campuses!$A$${FIRST}:$A$${LAST}`;
const BUILDING = `Buildings!$B$${FIRST}:$B$${LAST}`;
const ROOMLOC = `Rooms!$H$${FIRST}:$H$${LAST}`;
const DEPT = `Departments!$A$${FIRST}:$A$${LAST}`;
const EMAIL = `People!$B$${FIRST}:$B$${LAST}`;
const CAT = `Categories!$A$${FIRST}:$A$${LAST}`;
const SUBLOC = `'Sub-categories'!$K$${FIRST}:$K$${LAST}`;
const VENDOR = `Vendors!$A$${FIRST}:$A$${LAST}`;

const col = (h, w = 18, note = null, req = false, kind = "text", extra = {}) => ({ h, w, note, req, kind, ...extra });

const start = wb.addWorksheet("Start here", { views: [{ showGridLines: false }] });

function sheet(title, intro, cols, example, rowsTo = LAST, helper = null) {
  const ws = wb.addWorksheet(title, { views: [{ state: "frozen", xSplit: 1, ySplit: 3 }] });
  const n = cols.length + (helper ? 1 : 0);
  ws.mergeCells(1, 1, 1, Math.max(n, 6));
  const t = ws.getCell(1, 1);
  t.value = intro;
  t.font = { name: F, size: 10.5, color: { argb: INK } };
  t.alignment = { wrapText: true, vertical: "middle" };
  ws.getRow(1).height = 48;
  ws.getRow(2).height = 34;
  cols.forEach((c, i) => {
    const j = i + 1;
    ws.getColumn(j).width = c.w;
    const h = ws.getCell(2, j);
    h.value = c.h + (c.req ? " *" : "");
    h.font = { name: F, bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    h.fill = HEAD_FILL;
    h.border = BOX;
    h.alignment = { wrapText: true, vertical: "middle" };
    if (c.note) h.note = { texts: [{ text: c.note }] };
    let v = example[i] ?? null;
    if (c.kind === "date" && typeof v === "string" && v) v = toDate(v);
    const ex = ws.getCell(3, j);
    ex.value = v === "" ? null : v;
    ex.font = { name: F, italic: true, size: 10, color: { argb: GREY } };
    ex.fill = EX_FILL;
    ex.border = BOX;
    const fmt = c.kind === "date" ? DATE_FMT : c.kind === "money" ? "#,##0.00" : c.kind === "int" ? "0" : c.kind === "num" ? "General" : "@";
    ex.numFmt = fmt === "@" ? "General" : fmt;
    for (let r = FIRST; r <= rowsTo; r++) {
      const cc = ws.getCell(r, j);
      cc.fill = IN_FILL;
      cc.border = BOX;
      cc.font = { name: F, size: 10, color: { argb: INK } };
      cc.numFmt = fmt;
    }
    const rng = `${L(j)}${FIRST}:${L(j)}${rowsTo}`;
    let dv = null;
    if (c.kind.startsWith("list:")) {
      dv = { type: "list", allowBlank: true, formulae: [c.kind.slice(5)], showErrorMessage: true, errorStyle: c.free ? "information" : "stop",
        errorTitle: "Not in the list", error: c.free ? "Not in the list: it will be added as a new one." : "Choose from the list (fill in the sheet it comes from first)." };
    } else if (c.kind === "date") {
      const cell = `${L(j)}${FIRST}`;
      dv = c.future
        ? { type: "custom", allowBlank: true, formulae: [`AND(ISNUMBER(${cell}),${cell}>=DATE(1950,1,1))`], showErrorMessage: true, errorTitle: "Date", error: "Enter a date as DD-MM-YYYY." }
        : { type: "custom", allowBlank: true, formulae: [`AND(ISNUMBER(${cell}),${cell}>=DATE(1950,1,1),${cell}<=TODAY())`], showErrorMessage: true, errorTitle: "Date", error: "Enter a date as DD-MM-YYYY, not after today." };
    } else if (c.kind === "money" || c.kind === "num") {
      dv = { type: "decimal", operator: "greaterThanOrEqual", allowBlank: true, formulae: [0], showErrorMessage: true, errorTitle: "Number", error: "Enter a number (0 or more), without ₹ or commas." };
    } else if (c.kind === "int") {
      const lo = c.min ?? 0;
      dv = { type: "whole", operator: "greaterThanOrEqual", allowBlank: true, formulae: [lo], showErrorMessage: true, errorTitle: "Whole number", error: `Enter a whole number (${lo} or more).` };
    }
    if (dv) ws.dataValidations.add(rng, dv);
  });
  if (helper) {
    const j = cols.length + 1;
    ws.getColumn(j).width = helper.w || 38;
    const h = ws.getCell(2, j);
    h.value = helper.h;
    h.font = { name: F, bold: true, size: 10, color: { argb: INK } };
    h.fill = AUTO_FILL;
    h.border = BOX;
    h.alignment = { wrapText: true, vertical: "middle" };
    h.note = { texts: [{ text: "Filled in for you. Other sheets pick from this column. Don't type here." }] };
    for (let r = 3; r <= rowsTo; r++) {
      const cc = ws.getCell(r, j);
      cc.value = { formula: helper.f(r) };
      cc.fill = AUTO_FILL;
      cc.border = BOX;
      cc.font = { name: F, size: 10, italic: r === 3, color: { argb: GREY } };
    }
  }
  return ws;
}
const label = (a, b) => (r) => `IF(${b}${r}="","",${a}${r}&" › "&${b}${r})`;

sheet("Campuses", "1 · CAMPUSES. One row per campus (most institutes have one). Buildings are listed on the next sheet.",
  [col("Campus name", 30, "As people know it, e.g. Main Campus.", true), col("Address", 60, "Full postal address. Optional.")],
  ["Main Campus", "Plot 12, Marine Drive, Kochi, Kerala 682031"]);

sheet("Buildings", "2 · BUILDINGS. One row per building or block. Keep building names different from each other.",
  [col("Campus", 26, "Pick from the Campuses sheet.", true, `list:${CAMPUS}`),
   col("Building or block name", 30, "e.g. Engineering Block. Must be unique.", true),
   col("Number of floors", 14, "Counting the ground floor as 1. Optional.", false, "int", { min: 1 })],
  ["Main Campus", "Engineering Block", 3]);

sheet("Rooms", "3 · ROOMS AND AREAS. One row per room or area where assets are kept (labs, classrooms, offices, corridors, stores). Room names must be different within a building.",
  [col("Building or block", 26, "Pick from the Buildings sheet.", true, `list:${BUILDING}`),
   col("Room or area name", 32, "As shown on the door, e.g. EB-G04 Marine Engineering Lab.", true),
   col("Room type", 20, "Pick one, or type your own.", false, `list:${LREF["Room type"]}`, { free: true }),
   col("Floor", 14, "e.g. Ground floor, 1st floor, Terrace."),
   col("Area (sq ft)", 12, "Optional.", false, "num"),
   col("Can be booked?", 12, "Yes if staff may reserve it (seminar halls, labs). Default No.", false, `list:${LREF["Yes or no"]}`),
   col("Notes", 30, "Optional.")],
  ["Engineering Block", "EB-G04 Marine Engineering Lab", "Laboratory", "Ground floor", 900, "No", ""], LAST,
  { h: "Location (filled in for you)", f: label("A", "B"), w: 44 });

sheet("Departments", "4 · DEPARTMENTS. One row per department. If a department sits under another (e.g. Marine Engineering under Academics), name the one above. Purchase requests go to the department's head for approval.",
  [col("Department name", 30, "e.g. Marine Engineering. Must be unique.", true),
   col("Comes under", 28, "Optional: the department above it. Pick from this sheet.", false, `list:${DEPT}`),
   col("Head of department (email)", 34, "Pick from the People sheet. Fill People first, or come back to this column.", false, `list:${EMAIL}`),
   col("Description", 40, "Optional.")],
  ["Marine Engineering", "Academics", "s.iyer@yourinstitute.edu.in", "Engine room, workshops and labs"]);

sheet("People", "5 · PEOPLE WHO WILL USE ASSETNXG. Each person gets an invitation email to set their password. One row per person. Heads of department are set on the Departments sheet, not here.",
  [col("Full name", 28, "As it should appear on requests and reports.", true),
   col("Email", 34, "Their own work email. The invitation goes here. Must be unique.", true),
   col("Mobile", 16, "10 digits. Optional."),
   col("Main role", 22, "Admin: runs the system. Faculty: raises requests. Technician / Housekeeping: field jobs. Procurement Manager, Procurement Executive, Accounts, Dean, Director: the purchase flow.", true, `list:${LREF["Role"]}`),
   col("Other roles", 26, "Optional, if they also hold another role, e.g. Accounts. Separate with commas."),
   col("Department", 26, "Pick from the Departments sheet.", false, `list:${DEPT}`),
   col("Designation", 24, "Job title, e.g. Assistant Professor, Lab Technician.")],
  ["Dr. S. Iyer", "s.iyer@yourinstitute.edu.in", "9847012345", "Faculty", "", "Marine Engineering", "Professor and HOD"]);

sheet("Categories", "6 · ASSET CATEGORIES. The broad groups, e.g. Electrical, Furniture, IT equipment, Lab equipment. The kinds within each group go on the next sheet.",
  [col("Category name", 30, "Must be unique.", true), col("Description", 50, "Optional.")],
  ["Electrical", "Air conditioners, fans, lights, generators, UPS"]);

sheet("Sub-categories", "7 · SUB-CATEGORIES: the kind of asset within a category, e.g. Electrical › Split AC. Add up to 3 extra details to record for every asset of this kind (e.g. Tonnage, in Ton).",
  [col("Category", 24, "Pick from the Categories sheet.", true, `list:${CAT}`),
   col("Sub-category name", 26, "e.g. Split AC. Unique within its category.", true),
   col("Default priority", 14, "How urgent a breakdown is, for service requests. Optional.", false, `list:${LREF["Priority"]}`),
   col("Extra detail 1", 18, "e.g. Tonnage. Optional."), col("Unit 1", 10, "e.g. Ton. Optional."),
   col("Extra detail 2", 18, "e.g. Energy rating."), col("Unit 2", 10, "e.g. Star."),
   col("Extra detail 3", 18, "Optional."), col("Unit 3", 10, "Optional."),
   col("Checklists to use", 32, "Optional: names from the Checklists sheet, separated by commas.")],
  ["Electrical", "Split AC", "High", "Tonnage", "Ton", "Energy rating", "Star", "", "", "Split AC monthly service"], LAST,
  { h: "Sub-category (filled in for you)", f: label("A", "B"), w: 34 });

sheet("Vendors", "8 · VENDORS AND SUPPLIERS: those you bought assets from, and those who service them (AMC). Bank details are optional and are seen only by procurement, Accounts and Admins.",
  [col("Vendor name", 30, "Must be unique.", true), col("What they supply", 28, "Categories, e.g. Electrical, Furniture. Optional."),
   col("Contact person", 22), col("Phone", 16, "Digits, spaces and + ( ) - only."), col("Alternative phone", 16),
   col("Email", 30), col("Address", 40), col("GSTIN", 18, "15 characters. Optional."),
   col("Account holder name", 26, "Bank details: optional."), col("Bank name", 20), col("Branch", 18),
   col("Account number", 20, "Kept as text so leading zeros stay."), col("IFSC", 13, "11 characters, e.g. HDFC0001234."),
   col("Account type", 14, null, false, `list:${LREF["Account type"]}`), col("UPI ID", 22, "Optional, e.g. name@bank.")],
  ["Coolserve Engineers", "Electrical", "Rajesh Kumar", "+91 98470 11223", "", "sales@coolserve.example", "MG Road, Kochi 682016", "32AAKCC4410M1Z6", "Coolserve Engineers", "HDFC Bank", "Kakkanad", "50200012345678", "HDFC0001234", "Current", ""]);

sheet("Assets", "9 · ASSETS. One row per asset; for identical items in the same room (e.g. 30 chairs) use one row and put the number in “How many”. The AST- number and QR code are made by AssetNXG. Dates DD-MM-YYYY.",
  [col("Your tag / old number", 18, "Optional: your existing asset number or label. We keep it with the asset."),
   col("Asset name", 32, "e.g. Split AC 1.5 Ton, Marine Engineering lab.", true),
   col("Sub-category", 30, "Pick: Category › Sub-category (from the Sub-categories sheet).", true, `list:${SUBLOC}`),
   col("Location", 44, "Pick: Building › Room (from the Rooms sheet).", true, `list:${ROOMLOC}`),
   col("How many", 9, "Identical units in this room. Default 1. Use 1 when you give a serial number.", false, "int", { min: 1 }),
   col("Status", 16, "Default Operational.", false, `list:${LREF["Asset status"]}`),
   col("Priority", 12, "Optional; blank takes the sub-category's.", false, `list:${LREF["Priority"]}`),
   col("Make / manufacturer", 20), col("Model", 18), col("Serial number", 20),
   col("Purchase price (₹ each)", 14, "Number only, without ₹ or commas.", false, "money"),
   col("Purchase date", 13, "DD-MM-YYYY, not after today.", false, "date"),
   col("Installation date", 13, "DD-MM-YYYY: on or after the purchase date, not after today.", false, "date"),
   col("Purchased from", 26, "Pick from the Vendors sheet.", false, `list:${VENDOR}`),
   col("Warranty until", 13, "DD-MM-YYYY. The warranty starts on the purchase date. AMCs go on the Warranty & AMC sheet.", false, "date", { future: true }),
   col("Assigned to (email)", 30, "Optional: the person responsible. Pick from the People sheet.", false, `list:${EMAIL}`),
   col("Extra details", 34, "Values for the sub-category's extra details, e.g. Tonnage: 1.5; Energy rating: 5"),
   col("Notes", 30)],
  ["AC-ME-014", "Split AC 1.5 Ton, Marine Engineering lab", "Electrical › Split AC", "Engineering Block › EB-G04 Marine Engineering Lab", 1, "Operational", "", "Voltas", "183V CZT", "CS15-88213-A", 26500, "05-01-2025", "10-01-2025", "Coolserve Engineers", "04-01-2027", "s.iyer@yourinstitute.edu.in", "Tonnage: 1.5; Energy rating: 5", ""], A_LAST);

sheet("Warranty & AMC", "10 · WARRANTY, EXTENDED WARRANTY AND AMC CONTRACTS covering one or more assets. A plain warranty on one asset can go in the Assets sheet's “Warranty until” instead. AssetNXG reminds you before each one ends.",
  [col("Type", 18, null, true, `list:${LREF["Contract type"]}`),
   col("Vendor", 26, "Pick from the Vendors sheet.", true, `list:${VENDOR}`),
   col("Contract number", 18, "Optional."),
   col("Starts on", 13, "DD-MM-YYYY.", true, "date", { future: true }),
   col("Ends on", 13, "DD-MM-YYYY, after the start.", true, "date", { future: true }),
   col("Cost (₹)", 14, "Optional.", false, "money"),
   col("What it covers", 40, "e.g. Preventive service every quarter, parts except gas."),
   col("Assets covered", 50, "Their “Your tag” values or names, separated by commas; or describe them, e.g. All split ACs in Engineering Block.", true)],
  ["AMC", "Coolserve Engineers", "CS/AMC/2026/118", "01-04-2026", "31-03-2027", 48000, "4 services a year, gas top-up included", "AC-ME-014, AC-ME-015, AC-ME-016"]);

sheet("Spares & inventory", "11 · SPARES AND STOCK (optional): parts and consumables you keep in a store, with how many you have now. The INV- number is made by AssetNXG.",
  [col("Item name", 30, "e.g. AC filter mesh, 1.5 Ton.", true),
   col("Sub-category", 30, "Pick: Category › Sub-category.", true, `list:${SUBLOC}`),
   col("In stock now", 11, "How many you have today (decimals allowed, e.g. 150.5 L).", true, "num"),
   col("Minimum stock", 11, "Shown as low stock at or below this. Optional.", false, "num"),
   col("Unit cost (₹)", 13, null, false, "money"),
   col("Make", 16), col("Model", 16), col("Part number", 16),
   col("Store location", 40, "Pick: Building › Room.", false, `list:${ROOMLOC}`),
   col("Shelf or bin", 16, "e.g. Rack B, shelf 3."),
   col("Supplier", 24, "Pick from the Vendors sheet.", false, `list:${VENDOR}`),
   col("Purchase date", 13, null, false, "date"),
   col("Warranty until", 13, null, false, "date", { future: true }),
   col("Notes", 26)],
  ["AC filter mesh, 1.5 Ton", "Electrical › Split AC", 12, 4, 350, "Voltas", "", "FLT-15", "Engineering Block › EB-G10 Store", "Rack B, shelf 3", "Coolserve Engineers", "15-11-2026", "", ""]);

sheet("Checklists", "12 · MAINTENANCE AND INSPECTION CHECKLISTS (optional). One row per step; repeat the checklist name on each of its rows. Name them on the Sub-categories sheet to use them for that kind of asset.",
  [col("Checklist name", 30, "e.g. Split AC monthly service. Same name on every step of one checklist.", true),
   col("Kind", 22, "Preventive maintenance: routine servicing. Inspection: pass / fail checks.", true, `list:${LREF["Checklist kind"]}`),
   col("How often", 14, null, true, `list:${LREF["How often"]}`),
   col("Step no.", 8, null, true, "int", { min: 1 }),
   col("What to check or do", 44, "e.g. Clean the indoor filter.", true),
   col("Answer", 14, "Tick (done), Pass or fail, Yes or no, a Number (e.g. a reading) or Text.", false, `list:${LREF["Answer type"]}`),
   col("Unit", 10, "For a Number answer, e.g. °C, psi."),
   col("Photo needed?", 12, null, false, `list:${LREF["Yes or no"]}`),
   col("Must be answered?", 12, "Default Yes.", false, `list:${LREF["Yes or no"]}`)],
  ["Split AC monthly service", "Preventive maintenance", "Monthly", 1, "Clean the indoor filter", "Tick", "", "No", "Yes"]);

// Lists
const lists = wb.addWorksheet("Lists");
Object.entries(LISTS).forEach(([name, vals], i) => {
  const c = lists.getCell(1, i + 1);
  c.value = name;
  c.font = { name: F, bold: true, color: { argb: "FFFFFFFF" } };
  c.fill = HEAD_FILL;
  lists.getColumn(i + 1).width = 22;
  vals.forEach((v, k) => { const x = lists.getCell(k + 2, i + 1); x.value = v; x.font = { name: F, size: 10 }; });
});
const lr = Math.max(...Object.values(LISTS).map((v) => v.length)) + 3;
lists.getCell(lr, 1).value = "These lists feed the drop-downs. Please don't change them.";
lists.getCell(lr, 1).font = { name: F, italic: true, color: { argb: GREY } };

// Start here
const s = start;
[4, 30, 72, 14].forEach((w, i) => (s.getColumn(i + 1).width = w));
let r = 2;
const put = (row, c, v, font, extra = {}) => { const x = s.getCell(row, c); x.value = v; x.font = { name: F, ...font }; Object.assign(x, extra); return x; };
put(r, 2, "Asset and master data for AssetNXG", { bold: true, size: 18, color: { argb: INK } });
r++; put(r, 2, "Fill in what you have and send the file back. We load it into AssetNXG for you; nobody needs to type it into the system.", { size: 11, color: { argb: GREY } });
r += 2; put(r, 2, "How to fill it in", { bold: true, size: 12.5, color: { argb: INK } });
const tips = [
  "Go through the sheets in order (1 to 12): later sheets pick names from earlier ones in drop-down lists.",
  "Type only in the yellow cells. Row 3 on each sheet (grey) is an example: leave it or overwrite it; it is not loaded.",
  "Columns marked * are needed. Everything else is optional: leave it blank if you don't know.",
  "Point at a column heading to read a short note about it.",
  "Dates as DD-MM-YYYY (e.g. 05-01-2025). Amounts in rupees, as numbers only (26500, not ₹26,500).",
  "Use the same spelling for a name everywhere (a vendor, a room, a person's email). The drop-downs help.",
  "Don't rename, move or delete sheets or columns, and don't merge cells.",
  "Numbers such as AST-0001, ROM-0001, VND-0001 and QR codes are made by AssetNXG. Your own tag numbers go in “Your tag / old number”.",
  "Photos, invoices and warranty cards: if you have them, send them separately in folders named after each asset's “Your tag”.",
];
for (const tip of tips) {
  r++;
  put(r, 2, "•", { bold: true, color: { argb: BLUE } }).alignment = { horizontal: "right", vertical: "top" };
  put(r, 3, tip, { size: 10.5, color: { argb: INK } }).alignment = { wrapText: true, vertical: "top" };
  s.getRow(r).height = 30;
}
r += 2; put(r, 2, "Colours", { bold: true, size: 12.5, color: { argb: INK } });
for (const [f, text] of [[IN_FILL, "Fill in"], [EX_FILL, "Example row (not loaded)"], [AUTO_FILL, "Filled in for you; don't type here"], [HEAD_FILL, "Column headings; * means needed"]]) {
  r++;
  const c = s.getCell(r, 2); c.fill = f; c.border = BOX;
  put(r, 3, text, { size: 10.5 });
}
r += 2; put(r, 2, "The sheets", { bold: true, size: 12.5, color: { argb: INK } });
r++;
["Sheet", "What goes in it", "Needed?"].forEach((h, k) => { const c = put(r, k + 2, h, { bold: true, color: { argb: "FFFFFFFF" } }); c.fill = HEAD_FILL; c.border = BOX; });
const rows = [
  ["Campuses", "Each campus and its address", "Yes"],
  ["Buildings", "Buildings or blocks on each campus, and their floors", "Yes"],
  ["Rooms", "Rooms and areas where assets are kept", "Yes"],
  ["Departments", "Departments, which comes under which, and each head", "Yes"],
  ["People", "Everyone who will use AssetNXG: they get an invitation email", "Yes"],
  ["Categories", "Broad asset groups, e.g. Electrical, Furniture", "Yes"],
  ["Sub-categories", "Kinds of asset in each group, e.g. Split AC, and the details to record", "Yes"],
  ["Vendors", "Suppliers and service vendors, with GSTIN and bank details", "Yes"],
  ["Assets", "Every asset: what, where, make, model, serial, price, dates, warranty", "Yes"],
  ["Warranty & AMC", "Warranty, extended warranty and AMC contracts covering assets", "If any"],
  ["Spares & inventory", "Parts and consumables in store, with stock today", "Optional"],
  ["Checklists", "Steps for routine maintenance and inspections", "Optional"],
];
rows.forEach(([name, what, need], k) => {
  r++;
  const a = put(r, 2, { text: `${k + 1} · ${name}`, hyperlink: `#'${name}'!A4` }, { size: 10.5, color: { argb: BLUE }, underline: true });
  a.border = BOX;
  put(r, 3, what, { size: 10.5 }).border = BOX;
  put(r, 4, need, { size: 10.5 }).border = BOX;
});
r += 2; put(r, 2, "Privacy", { bold: true, size: 12.5, color: { argb: INK } });
r++; const pv = put(r, 3, "This file holds people's emails and vendors' bank details. Share it only with the person who sent it to you, and delete extra copies once it has been loaded.", { size: 10.5 });
pv.alignment = { wrapText: true, vertical: "top" }; s.getRow(r).height = 30;

wb.xlsx.writeFile(OUT).then(() => console.log("saved", OUT));
