---
id: EDS-92
kind: fix
area: eds
needs: []
value: low
status: backlog
---

# A site configuration written on a retry forgets the admins the first try lost

Filed 2026-12-03, from the review of EDS-86. Read from the code, not seen live.

Writing a site configuration over an existing one can lose site admins, and the answer names them in
`lostGrants`. When that first write also ends in a 403, `writeSiteConfig` (`siteConfigRegistrar.ts`)
waits for access to arrive and tries again, and answers only with the retry's outcome. A retry that
succeeds says `{ registered: true }`, so the admins the first write lost are never named. The wizard,
a repair and a reset all go through it.

What to do: collect `lostGrants` from the first write and from every retry, and put them on the
outcome, whether it succeeds or not.
