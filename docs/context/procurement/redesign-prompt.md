# Prompt: redesign the AssetNXG procurement workflow (desktop + phone)

> For Claude Design. Written 10-12-2026 for the owner's review; nothing is built from it until the owner approves the design.
> The flow and every rule below are the owner's agreed requirements (docs/context/06 §B). Change the **screens**, never the **rules**.

---

## 1. Who you are designing for

AssetNXG is a facility and asset management product sold to colleges and institutes under each client's own name and logo (e.g. a maritime college). Its Procurement module runs the client's purchase procedure from "we need something" to "the vendor is paid".

People (one person can hold several roles):

| Person | What they do in procurement | Where |
|---|---|---|
| **Requester** (any staff member with a department: faculty, technician…) | Raises a purchase request; follows it; registers the assets they receive; checks a service | Desktop and phone |
| **HOD** (head of the requester's department) | Approves the need; later **compares the quotations and selects one** (desktop only) | Desktop; approves on the phone too |
| **Procurement Executive** | Collects quotations, sends them to the HOD; receives the goods, puts them into the inventory, issues them; records vendor updates and documents | Desktop |
| **Procurement Manager** | Approves the selected vendor; on an urgent request selects the vendor himself; writes the purchase order and its payment schedule; asks for payments; can do the Executive's work | Desktop |
| **Dean** | Approves every purchase; approves every payment | Desktop and phone |
| **Director** | Also approves purchases **above ₹1,00,000**; approves every payment after the Dean | Desktop and phone |
| **Accounts** | Approves the purchase order before it goes out; records payments | Desktop |
| **Admin** | Sees everything; sets up "Who approves what", PO terms, vendors | Desktop |

## 2. The flow (fixed: design around it)

**Standard route**
1. Requester raises the request: **Goods** (each item an *Asset*, e.g. an AC, or a *Consumable*, e.g. toner) or a **Service**; quantity, estimated cost, why, needed by.
2. HOD approves the need (or sends back / rejects, with a reason).
3. Executive collects **at least 2 quotations** (client setting) and sends them to the HOD.
4. HOD compares and **selects one, with a reason**, or asks for more quotations.
5. Procurement Manager approves the selected vendor.
6. Dean approves. 7. Director approves **only when the total (with tax) is above ₹1,00,000**.
8. Manager writes the **purchase order**: delivery, terms, documents the vendor must send, and a **payment schedule** of 1–10 parts adding up to 100% (advance, on dispatch, on delivery, after receipt / work accepted, or on a date; "within N days").
9. Accounts approves the PO (or sends it back to the Manager). 10. Manager or Executive sends it to the vendor.
11. Vendor updates are recorded: confirmed (with their reference), dispatched, delayed, new date, work started/done.
12. **Goods**: the Executive records each delivery (received / accepted / rejected with reason; delivery note number; photos optional) → marks it received → **adds it to the inventory** (into the item the request already uses) → **issues** it to the requester. Each *asset* unit then waits for the **requester to register** it (room, serial number, installation date). Rejected goods stay due; replacements are another delivery.
    **Service**: the Executive asks the requester to check the work → requester answers **Work done** (remarks, photos, rating 1–5) or **Not satisfactory** (goes back to the Executive) → Executive marks it received.
13. **Documents** the PO asked for (warranty card, manual, work completion report…) are marked received; only the Manager can waive one, with a reason.
14. **Payments**: when a part is due the Manager asks for it → **Dean, then Director** approve → Accounts records the payment (date, how, reference, amount, TDS); never more than the part. Mistakes are reversed with a reason, never deleted.
15. The request **completes** when everything is issued (or the work accepted) and the documents are in; the **PO closes when it is fully paid**. Then the Executive or Manager **rates the vendor** (6 criteria, 1–5).

**Urgent route**: HOD approval stays; **no quotation collection**: the Manager selects the vendor and enters the prices directly; the rest of the chain applies. A 48-hour clock is shown from submission.

**Always**
- Send back by Manager/Dean/Director → back to the HOD to select again (urgent: to the Manager). HOD's send back of the need → back to the requester.
- Nobody approves their own request; nobody approves two steps of the same request; whoever asked for or approved a payment can't record it.
- Payments and vendor bank details are seen only by Manager, Executive, Accounts, Dean, Director and Admins, never by requesters or HODs.
- Every step is in the history: who, when, remarks.
- Numbers come from the system: REQ-2026-0014, PO-2026-0009, GRN-…, ISS-…, PAY-….

## 3. What is wrong with the current screens (fix these)

1. **One purchase is split into three records** (Requisition, Purchase order, Payment), each on its own page and opening in its own window. People jump between them and lose the thread.
2. **A large modal window on top of a list**, with **dialogs on top of the modal**: three layers for work that lasts weeks. It feels cramped and fragile; the browser's Back button and links behave oddly.
3. **Tabs hide what matters.** "What do I do now?" and "who is it waiting for?" are not obvious; the next action is buried in a tab.
4. **Each record has its own stage bar** (request stages, PO stages, payment stages), so nobody sees the whole journey.
5. **Too many menu items** (Overview, Requisitions, Waiting for me, Purchase orders, Payments, Assets to register, My department, PO terms) for what is one process.

## 4. The design direction (my recommendation)

**A. One page per purchase: "the purchase file".** Its own address (`/procurement/REQ-2026-0014`), opened as a full page, not a window. It follows the purchase from request to final payment. The PO, deliveries, inventory, documents and payments are **sections of this page**, not separate places. Lists for Orders and Payments still exist as filtered views, but every row opens this same page at the right section.

**B. A journey bar across the top**, the same for everyone, in plain words:
`Request → Quotations → Approval → Order → Delivery → Payment → Done`
- Done steps ✓ with date; the current step highlighted with **who it is waiting for and for how long**; later steps muted.
- Variants: Urgent ("Vendor chosen by the Manager" instead of Quotations, plus the 48 h clock); Service ("Work check" instead of Delivery); the Director appears in Approval only above ₹1,00,000.

**C. A "Next step" panel right under it: the most important thing on the page.**
- **If it's your turn**: "Your turn: approve this purchase". What you are approving in one glance (vendor, total with tax, selected by the HOD because…), a remarks box and the buttons (Approve · Send back · Reject) **right there**, no dialog.
- **If it isn't**: "Waiting for Dr. Menon (Dean) since 2 days" and what happens next.
- **Requester's view**: "Your request is with the Dean. Next: the purchase order."

**D. The page body is the purchase's story, in order, not tabs.** Sections: Request · Quotations · Approvals · Purchase order · Delivery and inventory (or Work check) · Documents · Payments · Vendor rating.
- **Finished sections fold to one line** (who, when, the key figure), expandable.
- **The current section is open**, with its work in it.
- **Later sections are visible but muted** ("The PO is written after the approvals").

**E. A right-hand column of facts**, always visible: value (with tax), vendor, PO number, deliver by, paid so far; the **people** in the chain with a tick or a clock each; files; the latest 5 history lines with "All history".

**F. Bigger tasks become focused full pages, not dialogs**: Add a quotation (the 5-step wizard), **Compare and select**, Write the purchase order, Record a delivery, Add to inventory. Each has "← Back to REQ-2026-0014", numbered steps, the work in the middle, a **sticky footer** or summary column with the main button. Everything shorter is done **inside the Next step panel**, with no dialog: approve / send back / reject, send the quotations to the HOD, send the PO to the vendor, mark received, issue (a quantity per line), ask for a payment, record a payment (date, how, reference, amount, TDS, with the vendor's bank details beside it).

**G. Simpler menu**, Procurement section:
- **Home**: "Your tasks" (grouped by what to do: *Approve 3 · Collect quotations 2 · Record delivery 1 · Register assets 2*), then, for managers, the pipeline by step, this month's figures, late deliveries and payments due.
- **Purchases**: one list of every request you can see, with views: *Needs me · In progress · Ordered · Completed · All*, plus *My department* for HODs and *Orders* (PO view) for the Manager and Accounts.
- **Payments**: for the Manager, Accounts, Dean and Director.
- **Setup** (Admins): PO terms, Who approves what, Vendors.

**H. The lists**: a row opens the page (no modal). Columns: REQ, what (first item "+2 more"), department, value, **a mini journey** (7 dots) with the step in words, **waiting on** (person + days), needed by. Urgent rows carry a clear marker and their clock.

**I. Compare and select (HOD)**: one column per vendor, rows per item; total before tax, tax, total; delivery days; valid until (expired flagged); meets the specification; the vendor's rating ("4.2 of 5" / "Not rated yet" / "New vendor"); the quotation file to open. The lowest total is marked, never preselected. "Select this quotation" needs a reason; "Ask for more quotations" needs what's missing.

**J. Phone (390 px)**: My requests with the same journey (vertical), the request page with the Next step at the top, one-screen approve, Work check, Register an asset. No PO or payment recording on the phone.

## 5. Visual language (keep AssetNXG's)

- Calm, precise European B2B look: strict grid, small radii (4–8 px), 1 px borders, colour only for meaning. No gradients, no emoji, no "AI" look.
- Background #F6F7F9, surface #FFFFFF, border #DCE1E8, text #0F172A / #475569 / #5F6B7E.
- Primary blue #1D4ED8 (hover #1A43BF, weak #EAF0FE). Success #15803D, warning #B45309, danger #B91C1C, each with a light tint.
- IBM Plex Sans for text; **IBM Plex Mono for numbers like REQ-2026-0014 and amounts in tables**. Lucide icons, 1.5 px stroke.
- Sidebar (client logo + name at the top, "AssetNXG" at the bottom), header with search, notifications and the user.
- Dates **DD-MM-YYYY**, money **₹ with Indian grouping** (₹1,25,000.00), time zone IST.
- Plain words: "Waiting for the Dean", "Can start from", "Done by", never system words like "spend_pending" or "stage".
- Accessible: 4.5:1 text contrast, visible focus, 44 px touch targets on the phone, status never by colour alone (icon + words).

## 6. What to draw

Desktop 1440 px (and show the page reflows at 1024):
1. **Home**: Procurement Manager (tasks + pipeline + figures).
2. **Purchases list** with views and the mini journey.
3. **Purchase file, HOD approving the need**: Next step with inline approve.
4. **Purchase file, Executive collecting quotations**: Quotations section open, "Add a quotation", "Send to the HOD" (enabled at 2).
5. **Compare and select**: HOD, full page.
6. **Purchase file, Dean approving**: above ₹1,00,000, so the Director is shown next.
7. **Write the purchase order**: Manager, full page with the payment schedule (parts must add up to 100%, shown live).
8. **Purchase file, ordered and delivered**: Executive: deliveries, "Add to inventory" into the request's own item, Issue, units waiting to be registered, documents checklist.
9. **Purchase file, payments**: Accounts recording part 2 of 3; the parts list with paid / due / later.
10. **Requester's view**: the same page, read-only, friendly.
11. **Urgent** and **Service** variants of the journey bar.

Phone 390 × 844:
12. My requests (with journeys) · 13. Approve on the phone · 14. Work check (service).

Also: empty states ("Nothing waiting for you"), loading skeletons, a field error, a send-back banner ("Sent back by the Dean: …").

Use realistic Indian institute data (Marine Engineering, Navigation, Administration; ACs, lab equipment, toner, furniture; vendors with Indian names; ₹ values around ₹40,000 to ₹3,50,000). Use placeholders like [Client name] for the client's brand, never a real client's name or logo.

## 7. Every current feature: keep all of them

Taken from the live app (actions, pages and labels) on 10-12-2026, with the owner's additions, and the extras the owner dropped. The screen named is where the design shows it.

**Raising a request**
- Title, needed by, goods or a service, why it is needed: New request, Phone: new request.
- Items: what, specification, asset or consumable, quantity (decimals for consumables), unit, estimated cost: New request, Phone: new request.
- Urgent: why (critical item / Dean or Director), what happens if not bought; 48-hour clock: New request, Variants, Purchases list.
- Save draft, send for approval, change, withdraw (reason optional): New request, Next steps.
- Sent back to the requester: change and send again: Next steps.
- HOD found from the department (head above when the requester is the head; stand-ins): New request, Who approves what.

**Lists and finding things**
- Requisitions: Waiting for me, In progress, Raised by me, Sent back, All: Purchases list.
- Search, filters, choose columns, export to CSV: Purchases list, Orders list, Payments list.
- Purchase orders list, by status: Orders list.
- Payments: To request, Waiting for approval, To pay, Paid, All: Payments list.
- Waiting for me, with “What to do” (urgent first, then longest waiting): Home (Manager), Home by role.
- My department (HOD): Home (HOD).
- Assets to register (mine; Admins: all): Assets to register, Phone: register.

**Approving the need and the purchase**
- HOD: approve, send back, reject the need (remarks needed to send back or reject): Next steps, Phone: approve.
- Manager, Dean, Director (above ₹1,00,000): approve, send back to the HOD, reject: Dean approves, Next steps, Phone: approve.
- Approval chain with names, decisions, remarks and times: Dean approves.
- Nobody approves their own request or two steps of one: Who approves what, Payment states.
- Reminders to approvers after N days: Who approves what.

**Quotations and selection**
- Add a quotation in 5 steps: vendor (or add a new one), prices and tax, specification, terms and notes, file or “no file”: Add a quotation.
- Change or withdraw a quotation; expired ones flagged: Collecting quotations, Add a quotation.
- Send to the HOD once the minimum is in: Collecting quotations, Next steps.
- HOD compares (before tax, tax, total, delivery, valid until, spec, terms, rating, file) and selects with a reason: Compare and select.
- Ask for more quotations (what is missing); the Executive is told: Compare and select, Next steps.
- Urgent: the Manager enters the vendor’s prices and selects (one quotation): Next steps, Variants.
- HOD and requester can open the quotation files: Compare and select, Requester view.

**Purchase order**
- Generate from the selected quotation; items and prices locked: Next steps, Write the PO.
- Deliver to, deliver by, delivery method, payment mode: Write the PO.
- Delivery terms, T&C from templates; notes; what the vendor must provide: Write the PO, PO terms.
- Payment schedule: 1–10 parts = 100%, due event, date, within N days, start from a plan; terms text written from it: Write the PO, Payment states.
- PDF, marked “Draft, not approved” until Accounts approves: Write the PO, Next steps.
- Send to Accounts; Accounts approve or send back: Next steps.
- Send to the vendor: email it, record who it went to; copy recipients told: Next steps, Who approves what.
- Cancel the PO with a reason (before anything is received or paid): Next steps.
- Number format (prefix, ends with): Who approves what.

**Vendor updates**
- Confirmed (their reference), dispatched, partly dispatched, delayed, new date, work started, work done, note: Mark received, Next steps.
- A new date becomes the expected date; daily overdue reminder at 09:00: Mark received, Home (Manager).
- The requester is told about dispatch, delays, new dates, finished work: Requester view.

**Goods received, inventory, issue**
- Record goods received: arrived on, challan no., received / accepted / rejected, reason, warranty until: Record goods received.
- Documents that came with it; photos of the goods; notes: Record goods received.
- One delivery waiting to be marked at a time; mark received, change, cancel the receipt: Mark received.
- Rejected goods stay due; replacements are another delivery; no short close: Record goods received, Mark received.
- Add to the inventory item by item: category, sub-category (add on the spot), existing or new item, extra fields, same as previous, later, review: Add to inventory.
- A line already kept in an item always goes into it (safeguard): Add to inventory, Received, to issue.
- Issue to the requester: how many now, note; checked against real stock: Received, to issue.
- Requester registers each asset unit (room, serial, installed on, fields); reminder after 2 days; HOD told: Assets to register, Phone: register.

**Services and documents**
- Ask the requester to check the work: Next steps.
- Work done (remarks, photos, rating 1–5) or Not satisfactory (what, photos): Phone: work check, Next steps.
- Mark the service received; nothing stocked: Next steps, Variants.
- Documents to receive: mark received with file and note; Manager marks not needed with a reason: Received, to issue, Next steps.
- Completes on goods (or work) and documents; PO stays open until paid: Record a payment, Variants.

**Payments**
- Ask for a payment: part, full or less, invoice or proforma no. and date, remarks, file: Ask for a payment.
- Dean then Director approve, send back or reject (configurable): Approve a payment, Phone: approve payment, Who approves what.
- Sent back: change and send again, or cancel the request: Payment states.
- Record the payment: paid on, how, reference, amount, TDS, invoice, proof; vendor’s bank details: Record a payment.
- Part paid, record another; never more than the part: Payment states.
- Reverse a payment with a reason; nothing deleted: Payment states.
- Whoever asked or approved can’t record; no approval needed when no step is on: Payment states.
- Seen by Manager, Executive, Accounts, Dean, Director, Admins only: Requester view, Home (HOD).

**Vendor rating, home, setup, phone**
- Rate the vendor: 6 criteria 1–5, remarks; Past Performance skipped the first time; Manager can correct: Next steps.
- Home tiles for each role; number in the menu: Home by role, Home (Manager), Home (HOD).
- In progress by step, this month, ordered by department, latest steps: Home (Manager), Home by role, Home (HOD).
- PO terms: your details, templates, payment plans, checklist: PO terms.
- Who approves what: steps, amounts, on/off, order, rules: Who approves what.
- Phone: home tiles, my requests, new, approve, approve a payment, work check, register, see the order: Phone: home, Phone: my requests, Phone: new request, Phone: approve, Phone: approve payment, Phone: work check, Phone: register.
- Notifications (in-app, push), reports, vendors page, stand-ins: unchanged: Unchanged.

**Added by the owner, 10-12-2026**
- HOD changes a quantity (up or down), description or specification before approving the need; reason needed; requester told; old → new kept in the history: HOD changes items, Next steps.
- Manager ticks several due payments and asks for their approval together (each still Dean → Director): Ask for several payments.

**Dropped by the owner, 10-12-2026: not built**
- Files on the request itself: Not built.
- Add a note to the request: Not built.
- Separate warranty, installation and payment-terms rows per quotation (one “vendor’s terms” row is kept): Not built.

## 8. Owner additions (10-12-2026)

**HOD changes items before approving the need**
- The HOD may change an item's **quantity (up or down), description and specification**. They may not add or remove items, or change the kind (asset or consumable), the unit or the estimated cost each: for those, send it back to the requester.
- Assets stay whole numbers; consumables take up to 2 decimals.
- When anything changed, a **reason is needed**. "Approve with these changes" saves the changes and approves in one step, so there is never a half-done change.
- The request goes **straight on to the Procurement Executive**. The requester is notified. The history keeps each old → new value with the reason, and each changed item shows "Changed by the HOD". The estimate is worked out again.
- Only the person holding the pending need approval (the HOD, a stand-in, or the head above) can do it, and only at that step.
- **Needs one database change:** a new function that checks this, saves the items, logs the history, notifies the requester and approves, all at once.

**The Manager asks for several payments at once**
- On Payments → To request, the Manager ticks due parts. A bar shows the count and the total, and "Ask for approval of N…" opens one panel. Each row asks for the full part, with an optional invoice number and date; one remark covers all.
- Each becomes its own payment request (Dean, then Director, then Accounts), exactly as one asked alone.
- To ask for less than a full part, or to attach a file, ask for it on its own.
- If one can't go (e.g. someone else asked a moment ago), the rest still go, and the message says which one didn't and why.
- **No database change:** it uses the existing "ask for payment" once per part.

## 9. Screens drawn (canvas pages)

- **Start here:** Coverage.
- **Purchase file:** HOD changes items and approves · Dean approves · Executive collects quotations · Received, to issue · A delivery to mark received · Manager asks for a payment · Dean approves a payment · Accounts records a payment · Requester view.
- **Full-page tasks:** New request · Add a quotation (5 steps) · Compare and select · Write the PO · Record goods received · Add to the inventory.
- **Lists and home:** Home (Manager) · Home (HOD, with My department) · Home tasks for every role · Purchases · Purchase orders · Payments · Ask for several payments · Assets to register.
- **States and actions:** Journey variants · Every Next step by role (19 panels, including vendor rating) · Payments: every state and action.
- **Setup:** PO terms · Who approves what.
- **Phone:** Purchases home · My requests · New request · Approve a purchase · Approve a payment · Check a service · Register an asset.
