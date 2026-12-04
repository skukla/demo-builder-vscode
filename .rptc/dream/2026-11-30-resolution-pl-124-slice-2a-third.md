# Resolution of review pl-124-slice-2a-third

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/datapackZipHandlers.ts, src/features/data-installer/handlers/packSave.ts, tests/sop/own-sentences.test.ts, tests/sop/own-sentences.ledger.json

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the person-facing fallback sentences passed to datapackZipHandlers' failure (3 in this file, 6 in datapackLibraryHandlers.ts, 1 each in exportPackHandlers.ts:138 and undoLastSave.ts:174) are neither marked plain nor listed in the ledger, because the scan sees failure's `error: message` only as a rethrowRaw row, so the 75-of-330 pin undercounts what slice 2a left unmarked. | PROPOSE FIX | failure's fallback is now typed PlainText; the compiler named the 11 callers and each sentence is marked plain(). The plan and the pin now say 265 of 341 marked, 76 unmarked. |
| F2 | low | Request: installerEchoRefusal is now typed PlainText although its words ("send confirmName:...") are read only by an agent, against the rule that field-name sentences stay unmarked; nothing forces the type, since HandlerResponse.error is string and no class takes it. | PROPOSE FIX | installerEchoRefusal returns string again, with a comment; its row is back in the ledger. |
| F3 | medium | Correctness: failure treats DataInstallerApiError as known and returns its raw message (the request name plus Node or response-body text up to 500 chars) as the person's error, contrary to its own comment; this was there before the change. | DECLINE | There before this change, and what the screen shows is unchanged by 2a. DataInstallerApiError carries the service's raw answer by design (left as a plain Error, plan slice 2a results); answering it with a plain sentence is slice 4/5 screen work. |
| F4 | low | Correctness: a PlainError not in the known list (for example StoreChangesError) is logged twice, once by logger.error with the error and again by the new rawBehind warn line with the same raw text. | PROPOSE FIX | rawBehind is logged only for a known error; an unknown one is already logged whole by logger.error just above. |
| F5 | low | Correctness: the slice 2a no-longer-a-site checks assert the scan finds nothing, which also passes if the sentence is deleted or reworded, and their control reads a different file, so they do not prove the sentence is still thrown plain. | PROPOSE FIX | The named check now also asserts the source still throws new PlainError(plain(...)) with the sentence. The others pair with the area pin and plainWordsSurvive.test.ts. |
