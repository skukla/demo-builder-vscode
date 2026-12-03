---
id: EDS-89
kind: fix
area: eds
needs: []
value: low
status: backlog
---

# Diagnostics says AEM can't be reached when it answered with something that is not JSON

Filed 2026-12-03, from the review of EDS-88. Read from the code, not seen live.

The GitHub check in Diagnostics (`src/features/eds/services/github/githubCredentialProbe.ts`) asks AEM the
same question as the Code Sync check. When AEM answers 200 with a body that is not JSON, the read throws and
the verdict says "Couldn't reach AEM (…). … retry when back online.", although AEM did answer.

What to do: treat a `SyntaxError` there as an answer with no code status, and give it a verdict of its own,
so it does not fall through to "Credential is healthy".
