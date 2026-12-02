# 06 · New modules in v2

## A. Warranty and AMC reminders

**Why:** v1 stores `warranty_till` (assets, spares) and AMC dates (assets, vendors) but never warns anyone. Expiries are found only by running the Warranty & AMC report.

**What:**
- **Contracts.** Each warranty or AMC is a record: asset (or spare), type (Warranty / AMC / Extended warranty), vendor, contract no., start, end, cost, coverage notes, document. An asset can have a history of them.
  - v1's single `warranty_till` and `amc_*` columns migrate into the first contract.
- **Reminders.**
  - A daily pg_cron job at 08:00 IST finds contracts ending in **90, 60, 30, 7 and 0 days**. The offsets are an organisation setting.
  - It sends in-app, push and email alerts to Admins, plus the asset's assigned user if set. Each offset is sent once per contract.
  - Expired contracts show as "Expired" until renewed or marked "Not renewing".
- **Screens:**
  - dashboard "Expiring soon" panel;
  - asset page warranty/AMC panel with a days-left countdown;
  - **Renew** action: a new contract carrying the vendor forward, with the new dates and document;
  - the Warranty & AMC report uses contracts.
- **Built 19-11-2026 (Phase 5):** reminders at 08:00 IST on the client's reminder days (Admins change them on the Warranty & AMC page), sent once per day per contract to Admins and the covered assets' assigned people, in-app and push; the dashboard "Expiring soon" panel (up to the furthest reminder day, plus contracts ended in the last 30 days); an alert opens the contract; the drawer shows the last reminder. Email waits for a mail provider (owner).
- **Procurement link:** goods received as equipment (see B, 5.8) can be registered as an asset with its warranty already filled in.
- **Owner decisions 18-11-2026** (these replace the earlier "AMC on the vendor"):
  - **An AMC or warranty is a contract that covers one or more assets** (`contracts` + `contract_assets`): vendor, kind (AMC / Comprehensive AMC / Warranty / Extended warranty), contract no., dates, cost, coverage, document. One vendor servicing 40 ACs under one contract = one contract listing 40 assets; different terms = separate contracts. An asset can't be in two overlapping contracts of the same kind. Renewing carries the assets forward (`renewed_from_id`). Vendors have no AMC fields.
  - **Recording contracts is core, for every client.** This module adds the reminders, notifications, the "Expiring soon" panel and renewal follow-up; it stores no contract data of its own.
  - What a vendor supplies is chosen from the client's categories (`vendors.category_ids`), not free text.

## B. Procurement (SoMS procedure SOMSQP-PRO-01, Issue 02, 06-07-2026)

**Source:** `procurement/SoMSQP PRO 01 2026.pdf` (shared 17-11-2026; summary in `procurement/README.md`). Built to sections **5.1–5.11**, **configurable per organisation**, so other clients can use their own steps, with SoMS as the first template.

> **The workflow changed on 24-11-2026** (owner): see "Decision (owner, 24-11-2026): the procurement workflow" below. Where it differs, it replaces the step table, the step order of 16-11 and 17-11, the SoMS template under "Approvals and hierarchy", the receipt checks (5.8) and invoices and payments (5.10).

### Step by step

| § | Procedure | In the app | Record · statuses |
|---|---|---|---|
| 5.1 | Department identifies a need | **Requisition**: department, requester, items (description, specs, qty, est. cost), justification. Starts from: manual entry; low stock (5.9); parts needed on a work order; a store request that can't be filled (5.11) | FL1 · Draft → Submitted |
| 5.2 | Vendor selection; registration for regular providers; approved for one year | Vendor **registration** (company, capabilities, compliance docs: FL2) and **approved-until** date (one year). Only approved vendors can quote. Significant purchases get a quality-review flag (Director / Principal / PM) | FL2 · Pending → Approved → Renewal due → Discontinued |
| 5.3 | Feedback on each receipt; annual evaluation 1–5; a 1 means discontinued | **Feedback** at goods receipt (FL3). **Annual evaluation** prompted near approved-until (FL4). Score 1 → Discontinued, which blocks quotes and POs | FL3, FL4 |
| 5.4 | At least 2 quotations; check match; compare and negotiate | **Quotations** per requisition (vendor, items, prices, delivery, terms, file). Side-by-side comparison, "matches spec" tick, chosen quote with reason. PO blocked with fewer than the minimum quotes (setting, SoMS: 2) unless urgent | Quotes on FL1 |
| 5.5 | HOD → PM → Accounts per DoFA | **Approval chain**, each step logged with approver, time and remarks. Rejection returns it with a reason | Submitted → HOD approved → PM reviewed → Quoted → Accounts approved → (Director approved) → Approved / Rejected |
| 5.6 | Urgent requisition | **Urgent** flag with eligibility (critical item / Dean-or-Director request), urgency, impact, approving authority, the single vendor and justification (FL10). Goes straight to Dean/Director; one quote allowed. **Monthly urgent review** list; the same item recurring is flagged "report to Quality Manager (CASE log)". KPI: closure within 48 h | FL10 |
| 5.7 | PO after approval; copies to Principal and Head of Accounts; vendor acknowledges | **Purchase order** from the approved requisition and chosen quote. Number in the organisation's format (SoMS: `SOMSQP-PRO-01-FL5-PO-2026-v1`); PDF with T&C. Emailed to the vendor, copied to Principal and Head of Accounts. Vendor **acknowledgement** recorded (date / ref) | FL5 · Draft → Issued → Acknowledged → Part received → Received → Closed |
| 5.8 | Exec + requisitioner + Building Security Supervisor check against requisition, PO and invoice; delivery note, manual, warranty; Exec signs; feedback | **Goods receipt** per line: received / accepted / rejected qty, condition, checks by the three roles, delivery note / manual / warranty uploaded, Exec sign-off (FL6), feedback (FL3). Partial deliveries allowed. **Equipment → register as asset** (with warranty, feeding A) | FL6 + FL3 |
| 5.9 | Update stock; thresholds; monthly physical verification; consumption report | Receipt adds **stock movements**. Below threshold → draft requisition. **Monthly stock count** (counted vs system, adjustments with reason). **Consumption report**. Stock register (FL8), asset register (FL9) | FL8, FL9 |
| 5.10 | Check the invoice against PO/quote; tell the vendor of shortfalls; Accounts pays | **Invoice** with **three-way match** (PO ↔ receipt ↔ invoice), mismatches highlighted, "shortcoming sent to vendor" note. Forwarded to Accounts, who record **payment** (date, mode, ref, amount) | Received → Mismatch / Verified → Forwarded → Paid |
| 5.11 | Material request; store issues and closes | **Material request** (FL7) from a department or technician. Store In-charge issues (stock-out movement) and closes. Not in stock → one click raises a requisition | FL7 · Open → Issued / Part issued → Closed |

### Decisions (owner, 16-11-2026)

- **DoFA limits** are an organisation setting (approval levels with amount bands). Build now; the values come later from the DoFA policy.
- **No budgets in v1 of procurement.** Accounts approves against DoFA only, with no "budgeted / non-budgeted" categorisation and no balance check.
- **Order of steps:** HOD approves the need → PM reviews → Executive collects ≥2 quotes and picks one → Accounts approves that amount → Director if above the DoFA limit → PO.
- **No vendor logins.** Staff record vendor registration, quotes, acknowledgement and invoices with the vendor's files. Vendors get the PO by email.

### Decisions (owner, 17-11-2026)

- **DoFA bands are configurable** per organisation ("Who approves what" settings). No code change is needed when the values arrive.
- **The step order is confirmed:** HOD → Procurement Manager review → Executive collects quotes → Accounts → Director above the DoFA limit → PO.
- **Hierarchy = departments with heads, nested.** A person belongs to one department. There's no per-person "reports to".
- **Requester heads their own department, or the department has no head:** the approval goes **up** to the parent department's head. At the top, it goes to the Director.
- **New roles:** Dean and Quality Manager (Quality Manager retired on 25-11-2026).

### Decision (owner, 19-11-2026): where procurement people work

- **Procurement roles use the desk**, which shows them only the procurement pages: Procurement Manager, Procurement Executive, Accounts, Director and Dean (since 25-11-2026; Quality Manager, Store In-charge and Building Security Supervisor are retired). Everything else on the desk stays Admin-only. This is an exception to 01 "non-Admins never reach desktop pages".
- **HODs and other staff raise and track requisitions, and approve them, on the phone app** (`/mobile`). (Changed 02-12-2026: on the desktop too, and the HOD selects the quotation only there.)

### Decision (owner, 19-11-2026): scope, the flow only

"We only want to systemise the procurement flow." This replaces the wider table above where they differ.

- **In:** the flow itself: requisition (5.1), the approval chain (5.5), quotations with comparison and the chosen one (5.4), the spend approval, the purchase order and the vendor's acknowledgement (5.7), the goods receipt (5.8), and the invoice with the three-way match and payment (5.10). Also in:
  - the **urgent route** (5.6): Dean or Director, one quotation allowed, the FL10 reasons;
  - **the receipt adds to stock**, and equipment can be registered as an asset with its warranty (5.8, 5.9);
  - **material requests** with the store issuing them, a requisition when out of stock, and the monthly stock count (5.11, 5.9).
- **Out:**
  - vendor registration and "approved-until" (5.2): any vendor in the Vendors list can quote;
  - receipt feedback and the yearly vendor evaluation (5.3, FL2–FL4);
  - the quality-review flag;
  - KPIs (§8), the monthly urgent review and CASE-log alerts (5.6.3);
  - automatic non-conformity flags (§9.2) and retention periods (§7).

### Decisions (owner, 21-11-2026)

- **Admins see requisitions** on the desk (Procurement → Requisitions), with their items, approvals and quotations. They raise or approve one only where they could anyway (their own department, or a step that is theirs). The purchase-order pages stay with the procurement roles (invoices were removed on 24-11-2026).
- **The SoMS purchase-order number** follows its file-naming rule (§7.1, `[Document Reference]-[Category]-[Year]-[Version]`) with the running number before the version: `SOMSQP-PRO-01-FL5-PO-2026-0001-v1`. Set on "Who approves what" → Rules: number prefix `SOMSQP-PRO-01-FL5-PO`, number ends with `v1`. Other clients keep `PO-2026-0001` unless they set their own.
- **Email:** Resend is the likely provider, after a later discussion. Until then the purchase order is emailed by hand (download the PDF, then record who it was sent to), and alerts are in-app and push only.

### Built 21-11-2026: the store (5.11, 5.9). **Removed 27-11-2026** (owner: "we don't need the extra store"); kept here for the record

- **Store requests** (FL7, "material request") are raised on the phone (Profile → Store requests) by staff with a department, for items on the store's list (the spares list; both modules on). No approval step: the procedure has none.
- **The store gives** (the Procurement Executive, or the Manager) on the desk: Procurement → Store requests. Giving everything closes it; otherwise the store closes it with a reason. The requester is told each time.
- **Not in stock:** the **requester** raises a draft purchase request from the store request for what the store can't give, then checks and sends it as usual. Its lines point to the spares, so the receipt adds to stock.
- **Monthly stock count** (FL8) on the desk: Procurement → Stock counts. One per month, every item, a reason for each difference; finishing corrects the stock and tells the Procurement Manager and Admins. Reminders on the 1st and the 25th.
- **Admins** see store requests and counts (they keep the spares list); the other procurement roles see the pages.
- **Not built** (not in the owner's list of 19-11): a draft requisition when stock falls below its minimum, and a consumption report.

### Decision (owner, 02-12-2026): Desktop and Mobile

- **Every staff member has the desktop for procurement** (01 "Desktop and Mobile"): Overview, Requisitions, Waiting for me, Assets to register, and My department for a head of department. Purchase orders, Payments, PO terms, Reports, setup, Create and the AI assistant stay with the people who had them.
- **On the phone:** raise, track, approve, send back, reject, approve a payment (Dean, Director), check a service, register an asset. Comparing and selecting a quotation, POs, and asking for or recording payments are on the desktop.
- **Confirmed:** Accounts stays (approves the PO, records payments); the Executive approves nothing; Dean then Director approve every payment.
- **Waiting for me lists every requisition whose next step is the person's** (owner, 02-12-2026), with "What to do", urgent first and then the longest waiting: the Executive collects quotations, gets more when the HOD asks, or sends them to the HOD; the Manager approves, selects the vendor on an urgent one, or generates the PO; HOD, Dean and Director as before. Quotations are listed for the Executive only, though the Manager may collect them. Orders, deliveries, documents and payments stay tiles above the list. The number in the menu counts these and every approval (POs and payments too).
- **Alerts** open the record on the workspace in use. A pop-up carries `/go?type&table&id`, decided when it is tapped.

### Decision (owner, 01-12-2026): payments, documents before closing, vendor evaluation

This changes one line of the 24-11-2026 decision, "invoices and payments are out": **payments are in**. Invoices and three-way matching stay out; an invoice on a payment is always optional.

- **Payment schedule**: before a PO goes to Accounts the Procurement Manager says how it is paid, in 1 to 10 parts adding up to exactly 100%: in advance, on dispatch, on delivery, after everything is received (or the work is accepted), or on a date, "within N days". A PO starts from the client's default plan (PO terms → Payment plans). Accounts approves the schedule with the PO; then it is fixed. It is printed on the PO.
- **Payments**: once a part is due the Manager asks for it. A part is due when its event has happened; "within N days" is when it is to be paid by, so "30 days after receipt" can be asked for on receipt (confirmed by the owner, 01-12-2026). It goes to the **Dean, then the Director, for every payment** ("Who approves what" → Payments, can be changed), then Accounts pays and records it: date, how, reference, amount and TDS, in one or more payments. Never more than the part. Nothing is deleted: a mistake is a reversal with a reason.
- **Separation of duties**: whoever asked for a payment, or raised the requisition, can't approve it; whoever asked for or approved it can't record it as paid.
- **Who sees payments**: the Procurement Manager and Executive, Accounts, Dean, Director and Admins. Not requesters or HODs. The vendor's bank details the same.
- **Everything received before completing**: each ticked checklist item (warranty card, user manual, work completion report…) is marked received by the Executive or Manager; **only the Manager can waive one, with a reason**. The requisition completes on goods and documents; **the PO stays open until it is fully paid**. A PO can't be cancelled once anything is paid.
- **Vendor evaluation** once the requisition is completed, by the Executive or Manager (the Manager can correct it; never the requester): Product / Service Quality, Price Competitiveness, Delivery Capability, Technical Support, Compliance with Terms / Documentation, Past Performance, each 1-5, with remarks. It blocks nothing. The average shows on the vendor and in the quotation comparison, to the procurement roles, Admins and **the HOD selecting a quotation (average only, no remarks)**; not to the requester. A vendor nobody has rated gets no figure: "Not rated yet (1 order)" or "New vendor, no orders yet". **Past Performance is left out of a vendor's first evaluation** (the average is of the other five) and needed from the second.
- **Service requests**: no room selection on the form.
- **Reports**: Payments and Vendor performance; the procurement reports open for the Manager, Accounts, Dean and Director too.

### Decision (owner, 28-11-2026): procurement by type, vendor updates, PO terms, departments

- **Goods or a service** (owner): each request is one or the other. Goods items are an **Asset** (installed and tracked: an AC, a table) or a **Consumable** (used up: toner, diesel). (The room on a service item was removed on 01-12-2026, owner: the place, if it matters, is written in "Details". Older requests keep theirs.) Consumables and services take up to 2 decimals (150.5 L); assets are whole units. The inventory's stock takes decimals too.
- **Assets are registered by the requester** (owner): an asset issued to the requester leaves the stock and waits, one unit at a time, as "To register" on the phone. The requester (or an Admin) gives the building and room, serial number, installation date and the sub-category's extra fields, which creates the asset (with its documents and a running warranty as a contract). A daily reminder after 2 days; the HOD is told. This replaces the Executive choosing the room at issue (27/28-11).
- **Services** (owner): once the vendor says the work is done, the Executive asks the requester to check it. The requester answers **Work done** (remarks, photos, a 1-5 rating) or **Not satisfactory** (what is wrong, photos), which goes back to the Executive to get it fixed and ask again. After Work done the Executive marks it received: the PO closes and the request completes; nothing is stocked.
- **Vendor updates** between the PO going out and receiving: confirmed the order (with their reference; replaces "Record acknowledgement"), dispatched, partly dispatched, delayed, a new delivery date, work started / done (a service), a note. A new date becomes the PO's expected date, which the overdue reminder follows. The requester is told about dispatches, delays, new dates and finished work.
- **PO terms and the SoMS PO layout** (owner's sample "Purchase Order rev1.pdf"): delivery terms, payment terms and terms and conditions start from the client's templates (Procurement → PO terms) and can be changed on each draft PO; payment mode and delivery method; the checklists of what the vendor must provide with goods or a service, seeded from the sample. Vendors have GSTIN, an alternative phone and bank details; the client's address, invoice-to address, GST number and delivery phone are on the PO. The PDF follows the sample's sections and ends with the in-charge's and the vendor's signatures.
- **By department**: reports Procurement by department, Purchase register and Department spend by month (Admins); the Procurement overview shows the value ordered this financial year by department, split by type.

### Decision (owner, 27-11-2026, second round): items into the inventory, equipment, replacements, the review

- **Several items:** "Add to inventory" goes one item at a time ("Item 2 of 3"): category → sub-category → an existing inventory item, or a new one. "Same as the previous item" copies the previous item's category and sub-category; "Later" leaves an item waiting; a last step shows everything before it is added. One inventory item holds the whole accepted quantity of a line; a later delivery of the line is offered the same item.
- **New category / sub-category in a popup:** the category popup (name, description) opens the sub-category popup straight after. The Executive's sub-category popup has the name, description and the **extra fields** (owner); the SLA priority and checklists keep their defaults and an Admin sets them on the Categories page.
- **Extra fields:** a new inventory item fills in its sub-category's extra fields (required ones checked); an existing item shows its values and the stock change. (Before this, a required extra field made the step fail.) The receipt's warranty date goes onto the new item.
- **Equipment becomes an asset when it is issued** (owner): the Executive picks the building and room, optionally a serial number per unit and the installation date; each unit becomes an asset there with the item's details, extra fields, documents and running warranty, and leaves the stock. Admins are no longer asked to register received equipment separately (no double counting).
- **Replacements** (owner: "Replacements only"): only accepted goods count as delivered, so rejected goods stay due and the vendor's replacements are recorded as another delivery. A PO isn't closed short.
- **Date picker** on every date field, desk and phone.
- **Review fixes (owner: all four groups):** wrong text (the urgent hint; the approver chain now comes from "Who approves what"); duplicate requisitions after a "Saved, but…" error; the urgent clock stops when the request closes and shows on the phone; expired quotations flagged and warned about; quotation buttons hidden once a PO exists; "Mark as received" and "Issue" ask to confirm; the delivery note number is required on screen; a warning when Spares & inventory is off; the PO PDF says "DRAFT, NOT APPROVED" until Accounts approves; the HOD and the requester can open the vendors' quotation files (desk and phone) and see per-line prices on the phone; notifications for procurement tasks count as "Assigned to me"; the requester is told when a vendor is selected and when a PO is cancelled (Accounts too, if it was with them); approvers are told when a withdrawal cancels their step; a daily reminder (09:00 IST) to the Executive and Manager for deliveries past their date; the history also records quotation price changes, PO changes and files added; the phone shows the order (PO, status, vendor, delivery date, the vendor's confirmation).
- **Kept, for the owner to decide:** the "Bill" (invoice) file kind on receipts, as a copy of the vendor's bill; the HOD can still reject at the selection step.
- **Built:** migrations `procurement_inventory_review` and `fix_issue_without_equipment`; DB test `supabase/tests/procurement_inventory_review.sql`.

### Decision (owner, 27-11-2026): receiving, inventory, history, dashboards

On top of the 24-11 workflow below:
- **New vendor while entering a quotation:** the Procurement Executive, Manager or an Admin adds one (name, contact person, phone, email) from the quotation form (`procurement_add_vendor`). Admins keep the full details on the Vendors page.
- **Receiving in steps:**
  1. The Executive records the delivery against the PO: quantities received / accepted / rejected, a reason for any rejection, the delivery note, the equipment flag. **Photos of the goods** can be attached as evidence: optional (owner), several, JPEG / PNG / WebP (`procurement_files` kind `photo`).
  2. **Mark as received:** the PO's quantities and status; the requester is told. Nothing goes into the inventory yet. (Equipment: see the second round above.)
  3. **Add to inventory:** for each accepted line, a category → sub-category (either can be added on the spot by the Executive or Manager: `procurement_add_category`, `procurement_add_sub_category`) → an existing item in it or a new one. Stock goes up by the accepted quantity (`add_receipt_to_inventory`).
  4. **Issue to the requester:** only what is in the inventory and not yet issued. Everything issued, and the PO received → requisition completed, PO closed.
- **Everything goes into Spares & inventory** (owner); equipment becomes an asset when issued (second round).
- **Store requests and Stock counts are removed** (owner: "we don't need the extra store"): their pages on the desk and the phone, functions, tables (empty) and the monthly reminder.
- **History:** every step is recorded on the requisition (`requisition_events`, written by triggers and the functions, with who and when, and the remarks), shown on the desk and the phone to everyone who can see the requisition.
- **Dashboards:** the desk's Procurement → Overview (`/admin/procurement`), where the procurement roles now land: "Waiting for you" tiles by role (Executive, Manager, Dean / Director, Accounts, Admin), the requisitions in progress by stage (four stages), this month (sent to vendors, completed, average days, urgent open) and the latest steps. The phone's Purchase requests page has a summary at the top (waiting for you, your requests in progress, ordered, your department's in progress).

### Decision (owner, 24-11-2026): the procurement workflow

From the owner's "Procurement Management Workflow" (infographic and approval table). Two routes:

| # | Who | Does | Standard | Urgent (fast track) |
|---|---|---|---|---|
| 1 | Faculty / Technician / any user with a department | Raises the requisition | ✓ | ✓ (urgent, with its reasons) |
| 2 | HOD of the requester's department | Approves the need | ✓ | ✓ mandatory |
| 3 | Procurement Executive | Collects quotations (at least the minimum; SoMS 2) and sends them to the HOD | ✓ | skipped |
| 4 | HOD | Reviews and selects a quotation, with a reason | ✓ | — |
| 4u | Procurement Manager | Selects the vendor directly (enters the vendor's prices; this is also the PM's approval) | — | ✓ |
| 5 | Procurement Manager | Approves the selected vendor | ✓ | (done at 4u) |
| 6 | Dean | Approves the procurement | ✓ | ✓ |
| 7 | Director | Also approves when the value is **above ₹1,00,000** (exactly ₹1,00,000: the Dean is final) | ✓ | ✓ |
| 8 | Procurement Manager | Generates the purchase order | ✓ | ✓ |
| 9 | Accounts | Approves the purchase order (mandatory) | ✓ | ✓ |
| 10 | Procurement Manager or Executive | Sends it to the vendor | ✓ | ✓ |
| 11 | Procurement Executive | Receives against the PO: quantities, shortages and rejections (with a reason); only accepted items go into stock | ✓ | ✓ |
| 12 | Procurement Executive | Issues the goods to the requester, recorded against the requisition | ✓ | ✓ |

**Business rules (owner):**
- The HOD is found from the requester's department (Academics → its head, the Principal; Administration and Technical → their HODs). Built: the department's head, walking up when the requester is the head (unchanged).
- Up to and including ₹1,00,000 the Dean is the final approver; above it, the Dean then the Director.
- Urgent: HOD approval stays mandatory; no quotation collection; the PM selects the vendor; the rest of the chain and Accounts' PO approval still apply.
- Goods receipt: quantities checked against the PO; discrepancies recorded; only verified, accepted items go into inventory; issuing is recorded against the original requisition.

**Owner answers (24-11-2026):**
- **Invoices and payments are out** of AssetNXG (payments: changed by the owner on 01-12-2026, see above): receiving is the Executive matching the goods to the PO and adding them to stock. (Their tables and pages were removed; they were empty.)
- **Receipt:** the Executive only. The requester's and the Building Security Supervisor's checks are removed.
- **Stock:** "the inventory and stock need to be the same": every accepted item goes into the store list (Spares) and its stock, then out to the requester. A line without a store item is mapped at the receipt to an existing one or a new one (name, sub-category).
- **Send-back** by the PM, Dean or Director goes to the HOD to select again (urgent: to the PM). An HOD's send-back of the need goes to the requester, as before. At the selection the HOD can ask the Executive for more quotations.

**Defaults chosen for the owner to confirm:**
- The ₹1,00,000 value is the selected quotation's total, with tax (the existing "amount includes tax" setting).
- Amount bands read "above X, up to and including Y".
- Accounts approves or sends back a purchase order (back to the PM as a draft); it doesn't reject one.
- The PM or the Executive sends an approved PO to the vendor. The PM can also receive and issue, so a client without an Executive isn't stuck.
- Quantities are whole numbers (the store counts whole units).
- The urgent reasons (FL10) stay required.
- Equipment received is still flagged for an Admin to register as an asset. (Changed 27-11-2026: it becomes an asset when issued.)
- Store requests and the monthly stock count are unchanged. (Removed 27-11-2026.)

**Built (24-11-2026):** migrations `procurement_workflow_types` and `procurement_workflow_v2`.
- **The HOD's selection** is a step of the approval engine (stage `selection`), so stand-ins, alerts, reminders and "Waiting for me" work for it. It isn't an approval: "one approval per person" ignores it.
- **The PO approval** is a stage `po` on the purchase order ("Who approves what" → Purchase orders), the same for both routes.
- **New:** `send_quotations_to_hod`, `submit_purchase_order`, `issue_to_requester`, `requisition_issues` (ISS-…) and `requisition_issue_items`.
- **Statuses:**
  - requisition: draft → submitted → need_approved → selection_pending → spend_pending → approved → ordered → **completed**;
  - PO: draft → **pending_approval** → **approved** → issued → acknowledged → part_received → received → closed (when everything received has been issued).

### Roles

Roles are per membership and combinable.

> **Roles (owner, 25-11-2026):** Quality Manager, Building Security Supervisor and Store In-charge are not used in procurement and are retired: nobody can be given them, and their rows below are history. The store (store requests, the monthly count) is run by the Procurement Executive, with the Manager as the fallback, and they are the ones told about store requests and counts. "Director / Principal" is now just **Director**. In the database the three values stay in `app_role` (Postgres can't drop an enum value without rebuilding everything that uses it); check constraints on `memberships.roles` and `approval_steps.roles` block them, and no function or policy names them.

| In the procedure | In AssetNXG | Can do |
|---|---|---|
| Requisitioner (§5.1) | Any member with a department | Raise requisitions and material requests; track their own; join the receipt check (§5.8) |
| Department Head (HOD) | **The head of a department**: set on the department, not a role (`hod` stays in the enum, hidden from pickers) | Approve their department's requisitions (and sub-departments' when escalated); see their department's requisitions |
| Procurement Manager | `procurement_manager` | Review step; approve vendor registrations and evaluations (FL2, FL4); monthly urgent review (§5.6.3); all procurement records |
| Procurement Executive | `procurement_executive` | Quotes, chosen quote, PO (FL5), receipt sign-off (FL6), feedback (FL3), invoice check (§5.10), stock |
| Accounts Team | `accounts` | Spend approval per DoFA; payments |
| Director (was "Director / Principal") | `director` | High-value approval; urgent approval; quality review of significant purchases |
| Dean | `dean` (new) | Urgent approval with the Director (§5.6.2); can sit in DoFA bands |
| Building Security Supervisor | `security_supervisor` (retired 25-11-2026) | Receipt check (§5.8), removed 24-11-2026 |
| Store In-charge | `store_incharge` (retired 25-11-2026; the Procurement Executive does this) | Issues against material requests (FL7); monthly stock count (FL8) |
| Quality Manager / Head of Compliance | `quality_manager` (retired 25-11-2026) | Non-conformity flags (§9.2), recurring-urgent alerts (§5.6.3), KPI page (§8); read-only on procurement records |
| Principal, Head of Accounts (PO copies, §5.7) | Setting: **PO copy recipients** | Get the PO email copy |

### Approvals and hierarchy

**Department hierarchy** (built in Phase 2 with People):
- `departments.parent_id`, with a trigger that refuses cycles.
- `head_user_id` must be an active member and not a support login.
- `memberships.department_id`.
- `approval_delegations` (from, to, start and end dates in IST, reason) covers an approver on leave.
- `private.resolve_department_approver(dept, requester)`:
  1. Walk up from the requester's department to the first head who is set, active and not the requester.
  2. Use their delegate if one is active today, unless the delegate is the requester. A head's own requisition always goes up, even while someone stands in for them (built 18-11-2026; tests in `supabase/tests/approval_hierarchy.sql`).
  3. Past the top, go to the `director` role.
  4. Record a plain note, e.g. "Sent to the head of Academics because the requester heads Marine Engineering".

**"Who approves what"** (settings, Admin only, every change in `audit_log`):
- `approval_steps`: route (standard / urgent), stage (need / spend), position, label, approver (department head / role), roles (any of), amount_from, amount_to, active.
- A step applies when the amount is in `[amount_from, amount_to)`; empty means no limit. That covers both cumulative DoFA (Accounts always, plus Director above ₹X) and exclusive bands (Dean ₹1L–5L, Director above ₹5L).
- Need-stage amount = the requisition's estimate. Spend-stage amount = the chosen quote's total, with tax by default (setting).
- The screen lists the steps and shows a live band preview: "Up to ₹1,00,000: HOD → PM → Accounts · Above ₹1,00,000: … → Director".
- **SoMS template:**
  - Standard, need: HOD → Procurement Manager.
  - Standard, spend: Accounts → Director (above the DoFA limit).
  - Urgent: Dean or Director; minimum quotes 1; FL10 fields required.
  - Until the DoFA values arrive, the Director step has no lower limit (over-approve, never under-approve).

**Running an approval:**
- `approvals` rows (generic `entity_table`, `entity_id`) are a **snapshot** taken when a stage starts, so editing settings never changes requests in flight.
- **Submit** creates the need-stage rows. **Need approved** puts the request in the Executive's queue. **The chosen quote** (≥ minimum quotes unless urgent) creates the spend-stage rows. **All approved** allows a PO; a trigger refuses a PO before that. **An amount change** after approval restarts the spend stage.
- `decide_approval(id, approve | send_back | reject, remarks)` checks:
  - the caller is the assignee, their active delegate, or holds the step's role;
  - the caller is **never the requester**;
  - nobody approves two steps of the same request (setting, default on). If no one else is eligible, it says so plainly.
  - Remarks are required to send back or reject. Send back returns the request to the requester to edit and resubmit. Reject closes it.
- New notification types: `approval_requested`, `approval_returned`, `approval_rejected` and `requisition_approved`. A reminder follows after N days (setting). Urgent requests show the 48 h clock.
- Who sees a requisition:
  - the requester;
  - the heads of its department and of every department above it;
  - Procurement Manager, Procurement Executive, Accounts, Director and Dean;
  - anyone with a pending approval on it.

### Cross-cutting

- **Roles / permissions:** see "Roles" above.
- **Audit trail** of every step (who, when, remarks), for ISO 9001 (§9).
- **Files by year and category** (§7.1); retention periods per record type as settings (§7: e.g. PO 8 years, requisition 5 years).
- **KPIs** (§8): registered vendors and changes (annual); urgent requisitions (monthly); urgent closure ≤ 48 h; non-conformities.
- **Non-conformity flags** (§9.2), raised automatically: PO issued without approval, goods received without a delivery note, vendor not approved.
- **Numbers:** requisition, quote, PO, receipt, invoice, material request. Made by the DB with a per-organisation format (SoMS uses its FL codes).

### Tables (sketch)

- `vendor_registrations`, `vendor_evaluations`, `vendor_feedback`
- `requisitions`, `requisition_items`, `approvals` (generic snapshot rows: entity, stage, position, approver, assignee, status, decided by/at, remarks, route note)
- `approval_steps` ("Who approves what" settings); `approval_delegations` and the `departments` hierarchy (Phase 2)
- `quotations`, `quotation_items`
- `purchase_orders`, `po_items`, `goods_receipts`, `receipt_items`
- `invoices`, `payments`, `material_requests`, `material_request_items`
- `stock_movements`, `stock_counts`, `stock_count_lines`
- `procurement_settings` (minimum quotes, amount-includes-tax, one-approval-per-person, PO copy recipients, number formats, retention, reminder offsets)
- `non_conformities`

## C. AI assistant ("Ask AssetNXG")

**Scope v1 (owner's choice):** answers questions from the user's own data, and **proposes actions that the user confirms** before anything is saved.

**UX:**
- A chat panel in the admin app (later the field app), with answers streamed.
- Answers link to records (WO-…, AST-…).
- A proposed action shows as a card (what will be created or changed, with the fields) with **Confirm** / **Edit** / **Cancel**.

**How:**
- A server Route Handler uses `@anthropic-ai/sdk` with model **`claude-opus-5-5`**, adaptive thinking, and effort `medium`; tune it later.
  - The SDK **Tool Runner** (`client.beta.messages.toolRunner` with `betaZodTool`) drives the loop.
  - It streams to the browser.
  - Server-side refusal fallbacks are on (`fallbacks: "default"` with the server-side-fallback beta).
  - Validate every tool input with Zod.
- **Prompt caching:** keep the system prompt and tool list fixed and first (cache breakpoint). Per-request facts (user, org, today's IST date) go after it, never inside the cached part.
- **Security: tools run with the signed-in user's Supabase session (server client from cookies), so RLS limits the assistant to exactly what that user may see.** Never the service-role key.
- **Read tools:**
  - search assets / rooms / people / vendors;
  - get work orders / requests / inspections with filters (overdue, unassigned, due this week);
  - asset history; warranty/AMC status; stock levels; procurement status;
  - report summaries.
- **Write tools never write:**
  - they return a **proposed action** (type + validated payload), stored in `assistant_actions` as `proposed`;
  - Confirm calls the **same Server Action the normal screen uses**, so the same validation and RLS apply, then marks the action `confirmed` with the result;
  - examples: raise a service request, create / assign a work order, schedule PM, draft a requisition.
- **Logging:** conversations, messages and actions are stored per organisation and user. Usage (tokens) is logged for cost tracking.
- `ANTHROPIC_API_KEY` lives in env/Vercel only.

**Built 21-11-2026 (slice 1, read-only):** the chat panel (the sparkle button in the desk header, for desk users with the module), streamed answers with linked record numbers, earlier conversations (open, delete), and the read tools above: find records, work orders, service requests, inspections, one asset in full, contracts ending, stock levels, procurement status, and headline numbers. It says plainly that it can't change anything yet. Usage is logged per turn. Not yet tested against the live model or signed in. **Next (slice 2):** the write tools as proposed actions with Confirm / Edit / Cancel.

**Built 21-11-2026 (slice 2, proposed actions):** five suggestion tools: raise a service request, add a work order (optionally assigned), assign a work order, start a preventive schedule on assets, and draft a purchase request. Each looks up what the person named with their own session, asks when a name matches several, checks the details (the same Zod schema the card and Confirm use), stores the suggestion as `proposed` and shows a card. **Confirm** claims it (`claim_assistant_action`, so a double click can't run it twice), applies the card's edits (plain fields only: title, description, priority, dates, notes), and calls the normal screen's Server Action (`raiseRequest`, `createWorkOrder`, `assignWorkOrder`, `startSchedules`, `saveRequisition` as a draft); then `settle_assistant_action` marks it confirmed with the result and a link, or puts it back as proposed with the reason. **Cancel** marks it cancelled. Service requests, work orders, assignments and schedules are Admin-only, as on their screens; a purchase request is for anyone with a department. The room, asset or person can't be edited on the card: ask the assistant. Cards come back in their place when an earlier conversation is opened.
