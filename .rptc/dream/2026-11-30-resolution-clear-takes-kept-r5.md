# Resolution of review clear-takes-kept-r5

Date: 2026-11-30
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/handlers/demoDataInstanceClear.ts, tests/features/data-installer/handlers/demoDataHandlers-instance.test.ts, tests/features/data-installer/handlers/demoDataHandlers.testUtils.ts, src/features/data-installer/handlers/demoDataClear.ts, src/features/data-installer/services/demoDataWipe/wipePlan.ts, src/features/data-installer/services/demoBuilderEngine/removers.ts, src/features/data-installer/services/demoBuilderEngine/b2bContainers.ts, src/features/data-installer/services/importRequest.ts, src/features/data-installer/services/demoBuilderEngine/installRecord.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: leavingFor's fallback returns {} and so also drops the products the wipe deletes, which no other pack's removal can keep, so on that path a container holding only those products is kept and the wipe skips it (safe but more cautious than needed). | DECLINE | The fallback is defence only: the up-front record check stops the clearing before any removal when a record cannot be read (pinned by the instance test), so this branch runs only if a record breaks mid-run. Keeping nothing-leaving there is the most cautious answer and matches a plain uninstall; not worth another change before the live check. |
| F2 | low | Correctness: the 'unreadable sibling record' test stops at the up-front record check before deps.remove runs, so no test reaches leavingFor's catch branch. | DECLINE | Same reason: the branch is unreachable in today's flow, which the test and its comment state; the reachable behaviour (nothing uninstalled on an unreadable record) is tested. |
