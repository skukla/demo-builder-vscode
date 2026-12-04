# Resolution of review empty-installer-copy

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/datapackLibraryHandlers.ts, src/features/data-installer/services/datapackStoreWriter.ts, src/features/data-installer/services/datapackTransfer.ts, src/features/data-installer/services/emptyInstallerCopy.ts, tests/features/data-installer/handlers/datapackLibraryHandlers.test.ts, tests/features/data-installer/services/datapackTransfer.test.ts, tests/features/data-installer/services/emptyInstallerCopy.test.ts

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: When the connection drops or the client times out while a data type is being sent, the datapack this copy created stays and the SC is not told it may still be there, though the item says they are. | PROPOSE FIX | Once the copy has begun, an unexpected failure says the copy did not finish and the datapack may be left; tested, with a control for a failure before anything was sent. |
| F2 | low | Correctness: A 404 on the delete is logged as 'Deleted the empty ...' and returned as `removed`, so the SC loses the warning that the datapack may still be there. | PROPOSE FIX | Only an answer of deleted counts; not found leaves the warning. Tested. |
| F3 | low | Fit: The comment on removeIfEmpty still says this feature never deletes from the Data Installer, which this change makes untrue. | PROPOSE FIX | The comment names the one exception. |
