# Resolution of review pl-124-slice5-di-review6

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/ui/components/CopyToInstallerButton.tsx, tests/features/data-installer/ui/components/CopyToInstallerButton.test.tsx, src/features/data-installer/plainFailure.ts, src/features/data-installer/ui/components/AddDatapackFileModal.tsx

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| R1 | low | Request: when every data type fails to copy, the per-type plain reasons never reach the SC; this was there before the change. | DECLINE | Out of this step: an all-failed copy says "It was not copied: No data type could be copied.", which is plain and says what failed; showing per-type reasons there means changing how the request hook reads a failed answer's data, for every screen that uses it. Reported to the owner. |
| F3 | low | Fit: the choice `f.shown ?? storeRefusal(f.reason, store)` is written three times, and the copy button builds its line as a plain string. | PROPOSE FIX | Fixed: storeRefusal takes the whole row (shown, then a known cause, then the store), so all four callers make one call; the copy button builds its line with plainLine and plainName. |
| F4 | low | Fit: storedPlain marks any string as PlainText from a module eslint exempts, and its one caller marks an on-disk field as plain without checking it. | CONTEST (source src/features/data-installer/plainFailure.ts, VERIFIED) | Answered in the first review (F8): the Activity log's shown is only ever written from PlainText (engineActivityLog.ts shownOf), and plainFailure.ts is the area's translator, the one module allowed to mint; the residual (an entry written before the pass-through went) is stated in engineHistory.ts and reported to the owner. |
| F5 | low | Fit: many added lines exceed the repo's 100-character print width. | PROPOSE FIX | Fixed for the lines this change added: the loadResult and resultRows lines and the refusalWords and storeRefusal signatures are wrapped. |
