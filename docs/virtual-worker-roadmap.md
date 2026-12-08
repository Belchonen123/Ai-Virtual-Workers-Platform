# Virtual worker roadmap

Shipped in the Calendly and follow-up call work:

- Calendly API v2 health check, event-type sync, single-use scheduling links, and a 5-minute poll of scheduled events and cancellations. Signed webhooks (`invitee.created`, `invitee.canceled`, `routing_form_submission.created`) stay available on paid Calendly plans and share the same idempotent booking upsert.
- Bookings stored on the contact, mirrored onto the built-in calendar when one exists, and followed by a reminder, a no-show check, and a next-morning check-in. Those calls start unapproved.
- Follow-up queue with approval, quiet hours (8:00–21:00 local), business hours, retry delays, attempt caps, do-not-call, and outcomes. A “wants to meet” outcome drafts an email and a text with a Calendly link.
- Missed-call and callback rows created from the existing call summary, still unapproved.
- Persona, playbook, and calling-window settings.
- Lead score on the contact, owner inbox of open human tasks, action-item parsing into those tasks, a stored daily digest, and a 7-day analytics page.
- Audit entries for bookings, queue decisions, draft review, and settings changes.

Not built, on purpose:

- **Sending the drafts.** Approval records a decision. Resend and Twilio are not called from this flow, even if `OUTREACH_SEND_ENABLED` is set.
- **Calendly OAuth and multiple connected accounts.** One personal access token per deployment, claimed by one workspace.
- **A national do-not-call registry scrub.** Opt-out is in-app (the contact flag and the `dnc` / `do-not-call` tags) plus the quiet-hours window.
- **Per-contact time zones** beyond the zone on a Calendly booking. The queue otherwise uses the workspace zone.
- **Creating a Retell agent from the queue.** The worker must already have one.
- **Playbook experiments, local presence, and STIR/SHAKEN.**
- **Emailing the daily digest.** It is stored and shown on Worker analytics.
