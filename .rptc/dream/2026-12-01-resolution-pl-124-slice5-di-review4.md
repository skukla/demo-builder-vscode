# Resolution of review pl-124-slice5-di-review4

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/ui/components/AddDatapackFileModal.tsx, tests/features/data-installer/ui/components/AddDatapackFileModal.test.tsx, src/features/data-installer/services/recordedPack.ts, src/features/data-installer/handlers/libraryReads.ts, src/features/data-installer/handlers/dataInstallerHandlers.ts, src/features/data-installer/handlers/settingsLayerFile.ts, src/features/data-installer/handlers/libraryWriter.ts, src/features/data-installer/services/buildDatapackEngine.ts, src/features/data-installer/services/projectDatapackInstallDeps.ts, src/features/data-installer/services/installFailure.ts, tests/features/data-installer/services/installFailure.test.ts, src/features/data-installer/services/demoBuilderEngine/engine.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: the sentence-scan test still looks for the literal `new PlainError(plain('The datapack library cannot be read from here.'))` in buildDatapackEngine.ts, which now throws `new PlainError(LIBRARY_UNREADABLE_HERE)`, so that test fails. | PROPOSE FIX | Fixed: the test checks `new PlainError(LIBRARY_UNREADABLE_HERE)` in buildDatapackEngine.ts and that the sentence is marked plain where it is named, in recordedPack.ts (asking the scan there too). |
| F2 | medium | Correctness: the own-sentences ledger still lists the old settingsLayerFile.ts key with the inline library sentence, which the change replaced with LIBRARY_UNREACHABLE. | PROPOSE FIX | Fixed with plain_words ledger-sync. |
| F3 | medium | Request: the mislabel fix also hides Demo Builder's own 413 cause 'too large to send in one request', which the SC saw before. | PROPOSE FIX | Fixed: a 413 row carries a plain `shown` ("It's too large to send in one request.") from writePackToStore, and the screens show it. |
| F4 | low | Correctness: loadFileLayer treats every DatapackTransferError as 'already holds it', including the too-large refusal (exists false). | PROPOSE FIX | Fixed: only `error.exists` is reported as left as it is. |
| F5 | low | Correctness: the failed branch of loadFileLayer never sets `shown`, so a PlainError's own words are dropped. | PROPOSE FIX | Fixed: the failed branch carries `shown: plainOf(error)` when the error has our words, and a refused layer row's own `shown`. |
| F7 | low | Correctness: the new Add File test only checks the store sentence appears once, with no Data Installer target case and no failed-layer case. | PROPOSE FIX | Fixed: exact cases for My Datapacks, the Data Installer and the 413 sentence, plus a failed store-configuration layer with a raw reason. |
