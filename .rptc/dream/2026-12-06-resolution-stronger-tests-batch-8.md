# Resolution of review stronger-tests-batch-8

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/eds/handlers/blockLibraryPublish.test.ts, tests/features/project-creation/ui/steps/CommerceStep.wiring.test.tsx, tests/features/updates/services/adobeMcpUpdateChecker-plumbing.test.ts, tests/features/project-creation/ui/steps/projectCreationStepContent.test.tsx, tests/features/project-creation/ui/steps/projectCreationStepFooter.test.tsx, tests/features/project-creation/ui/wizard/wizardFooter.test.tsx, tests/features/project-creation/ui/components/BlockLibrariesStepContent.test.tsx

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the comment says the CommerceStep import must sit below the harness so mocks register before the step module loads, but the harness already imports CommerceStep and jest.mock calls are hoisted regardless, so the stated reason is false. | PROPOSE FIX | Deleted the false comment; the import order that matters (testUtils first) is already the file's first import. projectCreationPause.test.tsx was also reviewed (its deletion is in the diff; the reviewer confirmed each of its tests now exists exactly once in projectCreationStepContent/Footer) but is left out of scope because the file no longer exists. |
