# 04 · Data model

## v1 tables (one database per client)

From `reference/old-schema-baseline-0056.sql` plus 0057 and 0058. In v1, ids are `text`/uuid, and some dates are stored as text, both YYYY-MM-DD and older DD-MM-YYYY (see `parse_stored_date`).

| Table | Key columns |
|---|---|
| `profiles` | id (= auth user), email, full_name, role, department, phone |
| `departments` | name, code, description, head_user_id |
| `campuses` | name, code, address |
| `buildings` | campus_id, name, code, total_floors |
| `rooms` | building_id, name, room_number, type, floor, room_size_sqft, is_reservable, qr_code_key, status, current_occupant, last_printed_at |
| `room_types` | name (case-insensitive unique), created_by |
| `categories` | name, code, description |
| `sub_categories` | category_id, name, code, sla_priority, metadata_fields (json), pm_template_ids[], inspection_template_ids[] |
| `checklist_templates` | title, type (PM / Inspection), interval, items (json) |
| `assets` | asset_id (AST-), name, sub_category_id, room_id, manufacturer, model, serial, price, purchase_date, installation_date, last_serviced_date, warranty_till, maintenance_by, maintenance_vendor_id, amc_start/end_date, purchase_vendor_id, assigned_to_user_id, dynamic_specifications (json), image_url, notes, status, sla_priority, qr_code_url, last_printed_at |
| `asset_activity_logs` | asset_id, action, by_user, source (Manual / System / Bulk Import), remarks, reference_id, timestamp_epoch |
| `inventory_items` | inventory_number, name, sub_category_id, make/model/part/serial, quantity, min_stock_level, unit_cost, storage_location, room_id, vendor_id, purchase_date, warranty_till, dynamic_specifications, image_url, notes |
| `documents` | title, category, file_name/type/size, file_url, asset_id, inventory_item_id, uploaded_by_user_name |
| `vendors` | code, name, category_supplied, contact_person, email, phone, address, has_amc, amc_contract_no, amc_start/end_date |
| `service_requests` | ticket_id, title, description, type, priority, room_id, asset_id, status, requested_by_* (user_id, name, email, phone, role), sla_due_date, sla_hours, photo_urls, work_order_id/number/type, dismissal_reason/at/by, resolution_notes, assigned_to |
| `work_orders` | wo_number, type, title, asset_id, room_id, priority, source, source_ref_id, frequency, due_date, assigned_technician_id/name, status, checklist (template id, snapshot, responses), issue_logged, instructions, diagnosis, solution_taken, technician_remarks, parts_replaced (json), start/completion photo, executed_by, vendor_* (id, ticket_no, tech_name, tech_phone, service_date, job_sheet_url, remarks, cost), completed_at |
| `inspections` | inspection_number, asset_id, template_id, template_version, due_date, status, result, checklist snapshot/responses, remarks, instructions, conducted_by(_user_id), conducted_at, start_photo_url, photo_url, item_photos (json) |
| `outside_repairs` | repair_number, work_order_id, asset_id, scope, component_name, fault_description, sent_by, vendor_id, sent_date, expected_return_date, dispatch_ref, vendor_ref, estimated_cost, dispatch_photo_url, status, returned_date, outcome, actual_cost, return_remarks/photo, recorded_by, returned_by, overdue_notified_at |
| `reservations` | reservation_number, room_id, user_id, user_role, department_name, date, time_slot, slot_hour, purpose, status, group_booking_id |
| `room_access_logs` | room_id, user_id, user_name, user_role, purpose, check-in/out times and epochs, is_force_checkout, auto_checkout_note, activity_number, guest_email |
| `notifications` | user_id, type, title, body, ref_table, ref_id, is_read, pushed_at |
| `push_subscriptions` / `push_config` | per-device Web Push endpoints / VAPID keys (service role only) |
| `sla_settings` | priority, hours |

**Storage buckets:** evidence photos (`work-orders-evidence`), documents, asset and spare images. Public read by URL; owner-scoped write.

**Key DB functions:**
- numbering: `mint_work_order_number`, `set_service_request_ticket_id`, `set_inspection_number`;
- `schedule_asset_maintenance`, `next_schedule_date`, `work_order_follow_ups`, `inspection_follow_ups`, `skip_duplicate_follow_up`;
- `end_schedules_of_retired_asset`, `keep_templates_in_use`, `block_completion_with_open_outside_repairs`;
- `room_check_in` / `room_check_out` / `run_auto_checkouts`, `set_asset_status`;
- `limit_service_requests`, `set_service_request_sla`;
- the `notify_*` functions, `queue_push`, `register_push_subscription`;
- `qr_target_label`, `prevent_self_role_change`, `handle_new_user`, `is_admin` / `is_staff` / `current_user_role`.

**Scheduled jobs (pg_cron, UTC):**

| Job | When (IST) | Cron (UTC) |
|---|---|---|
| auto check-out | 23:59 | `29 18 * * *` |
| due-today reminders | 08:00 | `30 2 * * *` |
| outside-repair overdue | 09:00 | `30 3 * * *` |

## What changes in v2

1. **Organisations (multi-tenant).**
   - `organizations`: name, short name, subdomain/slug, logo, logo mark, locale, currency, time zone, settings json.
   - Every business table gets `organization_id` (not null, indexed), and every RLS policy checks it.
   - Unique constraints become `(organization_id, code)`.
   - Sequences/counters are **per organisation and type**: use a `counters` table with `(organization_id, kind, year)` and a function that increments it inside the insert trigger, rather than one global Postgres sequence. Numbers then restart per client.
2. **Memberships and permissions** replace `profiles.role`:
   - `memberships(user_id, organization_id, roles[] / permissions)`; a user can belong to more than one organisation (support logins).
   - Helper functions `current_org()`, `has_role(...)` and `has_permission(...)` are used in RLS, written as `(select ...)` so they evaluate once per query.
3. **Real types:** uuid ids, `date` / `timestamptz` columns (no text dates), numeric money, enums or check constraints for statuses.
4. **Stock movements** (new): every quantity change is a row (item, qty ±, reason, reference, balance, by, at). Covers receipts, issues, adjustments, deploy-to-asset and counts. Built in Phase 2 with `spares` (INV-#### from the DB, sub-category with its spec fields, min stock, unit cost, store room + shelf, supplier, purchase and warranty dates; Spares module): `stock_movements` (opening / received / issued / adjusted with the counted quantity / deployed with the asset), insert-only, the only way `spares.quantity` changes, never below 0. `deploy_spare()` creates the asset, records the movement, gives the asset the spare's documents and turns a running warranty into a warranty contract. A spare with history can't be deleted. Procurement adds receipts, material-request issues and counts.
5. **Generic audit log** (new): who did what, when, on which record, with before/after. Needed for ISO 9001 (procurement) and replaces ad-hoc logs where sensible. Keep `asset_activity_logs` as the asset timeline.
6. **Departments become a hierarchy** (owner, 17-11-2026; built in Phase 2):
   - `departments` adds `parent_id` (a department can sit under another; cycles refused by a trigger) and `active`. `head_user_id` must be an active member of the organisation and not a support login.
   - `memberships.department_id` replaces `profiles.department` (one department per person in each organisation).
   - `approval_delegations` (from_user, to_user, starts_on, ends_on, reason) covers an approver on leave.
   - "Head of department" comes from the department, not from a role. See `06-new-modules.md` §B, "Approvals and hierarchy".
7. **Warranty/AMC**: core `contracts` (vendor, kind, contract no., dates, cost, coverage, `renewed_from_id`, `not_renewing`) and `contract_assets` (contract ↔ asset, many-to-many), built with Assets. v1's vendor and asset AMC columns are not kept; the Warranty & AMC module adds reminders. See `06-new-modules.md` §A.
8. **Procurement tables**: see `06-new-modules.md`.
9. **Assistant**: `assistant_conversations`, `assistant_messages`, `assistant_actions` (proposed / confirmed / rejected, with payload and result).
10. **Documents** (built in Phase 2): `documents` (DOC-YYYY-#### from the DB, title, type Invoice / Warranty card / User guide / AMC contract / Other, file path, name, size and type taken from storage, `asset_ids`, `contract_ids` and `spare_ids` links). Files sit in a **private** bucket `documents` under `<organization id>/` (v1 was public by URL): staff of that client open them through one-minute signed links, only its Admins upload (browser → storage with a one-time signed upload link, up to 25 MB), and nothing is deleted through the API, so deleting a document removes the record and its links but keeps the file.
11. **QR codes** (built in Phase 2): rooms and assets keep a secret `qr_key` (never changes) and `last_printed_at` (written only by `mark_qr_printed()`, Admins). Labels link to `https://<client>.assetnxg.app/qr/<key>`; `qr_target(slug, key)` shows a signed-out scan the name and number only, on that client's address, for active clients. Sheets: room placards A6 (4 per A4, client logo), asset labels 5 × 5 cm (20 per A4); print view `/print/qr` and a vector PDF.
12. **Work orders** (Phase 3): one `work_orders` table for preventive, corrective and housekeeping jobs (Maintenance / Housekeeping modules). `code` is null ("Pending Assignment") until first assigned, then WO-PM / WO-CR / WO-HK-YYYY-#### from one counter per type and IST year. Statuses scheduled → in_progress → completed | cancelled (final; cancel needs a reason; jobs are never deleted). The database enforces "Can start from" for recurring PM, closing rules (PM completion photo, corrective solution, required checklist steps and photos), copies the checklist (template items or the fixed 5-step room list), moves the asset's status and notifies the assignee. Admins see all; assignees see their own. Field-app writes (photos, checklist answers) come through functions with the field app.
13. **PM schedules** (Phase 3): `schedules` (asset + PM checklist + first due date, priority from the asset or its sub-category; one running per asset and checklist; ended with a reason). Only `start_schedules()` adds them (many assets at once, max 500, first date today to 2 years ahead; returns scheduled / skipped with reasons) and makes the first job (source `scheduled`, `source_id` = the schedule). Completing a scheduled job makes the next (due = IST day done + interval; never two open). `stop_schedule()` ends one and cancels its job not yet started (not in v1; approved by the owner 18-11-2026). Retiring an asset ends its schedules and cancels its jobs not yet started. Inspection schedules join with inspections.
14. **Service requests** (Phase 3): `service_requests` (SR-YYYY-#### by the DB; requester name, email, phone and role stamped from the session; priority locked from the asset or sub-category; `sla_hours` and `due_at` fixed at insert from `organizations.sla_hours`, which only `set_sla_hours()` changes; statuses open / in_progress / resolved / closed, no Escalated). Rate limit 5/h guests, 30/h staff. `request_to_job()` makes the corrective or cleaning job (source `service_request`); the request follows its job (assigned → in progress, completed → resolved and the requester is told, cancelled → open again). `dismiss_request()` closes one with a reason the requester sees. Admins are notified of every new request (`request_raised`). Client logins no longer have UPDATE on `organizations` (fixed 18-11-2026; only platform and settings functions change it).
15. **Inspections** (Phase 3, Inspections module): `inspections` (INSP-YYYY-#### on creation; checklist copy + `template_version`; asset or room; statuses scheduled / in_progress / completed / cancelled; result pass / fail / not_applicable worked out on completion; responses per checkpoint {value pass|fail|na, remarks, photo}). Completing needs required answers, "What is wrong" on a fail and photos where required (N/A needs none). A failed inspection makes an unassigned corrective job (source `failed_inspection`, linked both ways). Schedules run inspection checklists too (`schedules.kind`), with "Can start from" and the next inspection on completion. Retiring an asset cancels its inspections not yet started (v1 deleted them). A scheduled job or inspection is ended with Stop schedule, not cancelled on its own.
16. **Outside repairs** (Phase 3, Outside repairs module): `outside_repairs` (OSR-YYYY-#### by the DB; sent from an open preventive or corrective job, never housekeeping; the asset is taken from the job; scope component (part name required) or complete asset; sent by technician or vendor; vendor, sent date (not in the future), expected return ≥ sent; gate pass / challan no., vendor's job no., estimated cost; statuses out / returned; return needs date and outcome repaired / replaced / not_repairable, with actual cost and remarks; a returned repair is final; never deleted). A job can't be completed while anything from it is still out. Admins are told when something is sent (`outside_repair_sent`), and once when it passes its expected date (`outside_repair_overdue`, pg_cron `outside-repairs-overdue` at 09:00 IST via `private.outside_repairs_overdue()`); a new expected date allows a fresh alert. Admins and the job's technician see and record them. Vendors with repairs on record can't be deleted. Photos come with the field app.
17. **Check-in/out and reservations** (Phase 3): `room_access_logs` (AL-A#### by the DB; room, person, name and role stamped, guest email for guests, purpose, in / out times, `forced` + note for the automatic check-out). Written only by `room_check_in(org, room, purpose)` and `room_check_out(org, room?)`; one open check-in per person; a guest's earlier visit is found by email (case-insensitive). Occupancy ("Occupied") is worked out from open check-ins, not stored on the room. `private.run_auto_checkouts()` (pg_cron `auto-checkout`, 18:29 UTC = 23:59 IST) checks everyone out, marks them forced, notifies them (`auto_checkout`) and marks past bookings Completed. Staff read the whole log; guests only their own. `reservations` (Reservations module; RSV-YYYY-#### per slot by the DB; room, `booked_on`, `slot_hour` 0–23, purpose, booked for, department, `group_id` for one request of many dates and hours; confirmed / completed / cancelled). One booking per room, date and hour (cancelled ones free the slot); no past date or slot already started (IST); only rooms that can be booked; up to a year ahead; a request is one insert, all or none. A booking can only be cancelled (reason required) or deleted, by Admins; staff read; guests never. A room with check-ins on record, or with slots still booked, can't be deleted. The desk day grid shows 07:00–22:00.
18. **Web Push and the morning reminder** (Phase 3): `push_subscriptions` (per device and person, not per client; endpoint unique, keys, failure count) written only by `register_push_subscription()` (browser push services only, well-formed keys; a browser re-registered by someone else moves to them); people read and remove their own. `push_config` (VAPID keys made on first use by the `send-push` Edge Function; service role only). Every new notification for a person with a device is queued by `private.queue_push()` through pg_net (never "[E2E]" titles); `send-push` (deployed without JWT checks, as v1) loads the row itself, sends it once (`pushed_at`) within 10 minutes, drops devices the push service rejects (404/410, or 5 failures). Admins' alerts open the desk page; others land on `/` until the field app. Service worker `/sw.js`; "Pop-up alerts on this device" in the account menu. `private.notify_due_today()` (pg_cron `due-today`, 02:30 UTC = 08:00 IST): one `due_today` per person per client per day listing their open preventive jobs and inspections due today (module on); a single item links straight to it. Email alerts are not built: they need a mail provider the owner chooses.
