-- Nobody outside the database asks "is this email a staff account here?"
-- any more (09-12-2026). guest_email_allowed could be called by anyone,
-- signed in or not, so a list of emails could be tested one by one to find
-- who works at a client. The guest form no longer asks it first: guest_join
-- refuses a staff email itself (it calls this function as its owner), and the
-- form shows that refusal.

revoke execute on function public.guest_email_allowed(text, text) from public, anon, authenticated;
