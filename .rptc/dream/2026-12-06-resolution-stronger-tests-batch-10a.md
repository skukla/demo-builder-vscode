# Resolution of review stronger-tests-batch-10a

Date: 2026-12-06
Reviewer: rptc:code-review-agent
Model: opus
Scope: tests/features/project-creation/helpers/envFileRegeneration.test.ts, tests/features/project-creation/helpers/envFileGenerator-serviceVars.test.ts, tests/features/project-creation/helpers/envFileGenerator-resolution.test.ts, tests/features/project-creation/ui/hooks/useCreationProgressPhase.test.tsx

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the new direct-renderHook block is nested inside a describe titled '(through ProjectCreationStep)', so the suite name is false for those four tests. | PROPOSE FIX | Moved the four direct hook tests into their own top-level describe ('useCreationProgressPhase: the flags the hook hands its caller') with its own beforeEach clearing mocks; suite passes. |
| F2 | low | Fit: the suite header still says it tests only regenerateProjectEnvFiles, but the moved block also tests regenerateComponentEnvFile. | PROPOSE FIX | Header now names both regenerateProjectEnvFiles and regenerateComponentEnvFile. |
| F3 | low | Correctness: the moved test 'skips an instance recorded with no install path' covers the same `!instance?.path` branch as the existing 'skips installed components that have no path' in the same file. | CONTEST (source tests/features/project-creation/helpers/envFileRegeneration.test.ts:139, VERIFIED) | Not a duplicate. The older test's pathless instance is 'ghost-component' (line 139), which has no registry definition, so with the path check removed it is still skipped by the next check and writeFile stays at one call: that test cannot catch a broken path check. The moved test's pathless instance is the registered 'test-component', so only the path check stops the write. Kept, with a comment beside it saying why. |
