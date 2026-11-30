# Resolution of review pl-124-slice-2a-fourth

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/datapackLibraryHandlers.ts, src/features/data-installer/handlers/exportPackHandlers.ts, src/features/data-installer/handlers/undoLastSave.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: build-datapack-from-export now returns only 'The datapack would be refused at install, so it was not written.', so the agent, the door's only caller, no longer learns which rows were refused or why, and that text reaches only Debug Logs. | PROPOSE FIX | The agent-only door answers its refusal with the reasons again, unmarked, exactly as before 2a (a comment says slice 3's agent field takes them). |
| F2 | low | Correctness: no test runs the packRowProblems refusal in exportPackHandlers, so the changed answer on that path (reasons dropped from error) is protected by nothing. | DECLINE | The path's answer is now the same as at HEAD (F1 restored it), so the missing test is a gap that predates 2a; worth filing with slice 3, which changes this answer. |
| F3 | low | Request: a rejected datapackName, raw input repeated back, is marked with plainName, though the plan says raw input repeated back stays unmarked until slice 3 and plainName is only for a name the SC sees and knows. | PROPOSE FIX | Restored to the original unmarked template string; its ledger row is back. |
| F4 | low | Fit: the confirm refusal was rejoined from two wrapped strings into one 158-character template line, past the repo's 100-column print width, with no wording change and no stated reason. | PROPOSE FIX | Restored the two-part string; the ledger row follows the new key. |
