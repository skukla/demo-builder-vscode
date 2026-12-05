# Resolution of review library-update-note

Date: 2026-12-05
Reviewer: ?
Model: opus
Scope: src/features/ai/server/applyUpdatesTool.ts, src/features/eds/services/addedEntriesRecord.ts, src/features/updates/services/blockLibraryPlan.ts, src/features/updates/services/updateApplyResult.ts, src/features/updates/services/updateApplyService.ts, tests/features/updates/services/updateApplyService-apply.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | The doc still says each file brought or left is named; on screen the files brought are now only counted. | PROPOSE FIX | Doc now says the row counts the blocks and files brought and names each one left; apply_updates names the files brought in agentDetail. Applied. |
| F2 | medium | The several-libraries test's regex accepts any project text, so going back to the folder name would pass. | PROPOSE FIX | The test gives the project a title different from its folder name and asserts the exact strings ('Lib A in Demo Store: ...'). Applied. |
| F3 | low | Three new single-line expressions run past the 100-character width. | PROPOSE FIX | The lead ternary is broken over lines; applied and detail are built with if-blocks. Applied. |
| F4 | low | agentDetail now also carries a success fact, but the window's tell doc still says it is only the raw words behind a message. | PROPOSE FIX | The tell doc now says only a failed row's agentDetail is sent, since a category's can hold a success fact. Applied. |
