-- The fixed room-cleaning checklist said "Dust desks, simulator cockpits &
-- fixtures": wording from the first client, shown to every client (audit
-- L24, 08-12-2026). Now "Dust desks, furniture & fixtures". Only the text
-- changes; the step keys stay, so answers already given still match. Jobs
-- already made keep the checklist they were made with.

create or replace function private.housekeeping_checklist()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"key":"dusting","text":"Dust desks, furniture & fixtures","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"mopping","text":"Sweep and wet mop entire floor with disinfectant","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"trash","text":"Empty waste bins & replace liner bags","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"sanitising","text":"Wipe door handles, switches & touchpoints","response":"checkbox","mandatory":false,"photo_required":false},
    {"key":"restroom","text":"Restroom deep-clean and supply replenishment","response":"checkbox","mandatory":false,"photo_required":false}
  ]'::jsonb;
$$;
