---
id: EDS-88
kind: fix
area: eds
needs: []
value: low
status: backlog
---

# An AEM answer with no code status reads as "no response"

Filed 2026-12-03, from the review of EDS-87. Read from the code, not seen live.

When AEM answers the Code Sync check but leaves out the code's status, `checkHelixStatus` in
`src/features/eds/services/github/githubAppService.ts` hands on no status at all. The SC then reads "no
response from AEM. Check your connection and re-run setup.", although AEM did answer.

What to do: hand on the answer's own status (`httpStatus: response.status`) there.
`buildUndeterminedAppCheckError` then says "AEM couldn't answer. Wait a minute, then re-run setup."
