---
id: EDS-88
kind: fix
area: eds
needs: []
value: low
status: shipped
---

# An AEM answer with no code status reads as "no response"

Filed 2026-12-03, from the review of EDS-87. Read from the code, not seen live.

When AEM answers the Code Sync check but leaves out the code's status, `checkHelixStatus` in
`src/features/eds/services/github/githubAppService.ts` hands on no status at all. The SC then reads "no
response from AEM. Check your connection and re-run setup.", although AEM did answer.

What to do: hand on the answer's own status (`httpStatus: response.status`) there.
`buildUndeterminedAppCheckError` then says "AEM couldn't answer. Wait a minute, then re-run setup."

## Shipped so far

- 2026-12-03  Built. An AEM answer that leaves out the code's status, or is not JSON at all, hands on its own HTTP status, so the SC reads "AEM couldn't answer. Wait a minute, then re-run setup." An answer that was cut off still reads as no response. Not seen live.
- 2026-12-09  Released in v1.0.0-beta.154
