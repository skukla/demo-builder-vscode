# Resolution of review quick-check-tool-review

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/rules/10-jest-pipe.rule, .claude/hooks/rules/11-jest-redirect.rule, .pipeline.yaml, src/features/data-installer/services/demoBuilderEngine/removalRuns.ts, src/features/data-installer/services/demoBuilderEngine/removers.ts, src/features/data-installer/services/demoBuilderEngine/runPack.ts, src/features/ai/server/applyUpdatesTool.ts, src/features/ai/server/dataInstallerDescriptors.ts, src/features/ai/server/demoPackageTools.ts, tests/sop/datapack-words.test.ts, tests/sop/god-file-ratchet.test.ts, tests/sop/toolboxTools.ts, scripts/lib/fileLimits.d.ts, scripts/lib/fileLimits.js, scripts/lib/quickCheck.d.ts, scripts/lib/quickCheck.js, scripts/quickCheck.mjs, tests/scripts/quickCheck.test.ts, tests/sop/rejected-words.test.ts, tests/sop/screenWords.scan.ts

6 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request: R-46 asks for `test <files|-t name>`, but `test -t NAME` without a path is refused. | PROPOSE FIX | Fixed: -t alone looks in all of tests/. |
| F2 | low | Correctness: a `check` started during mutate's first clean run passes the guard, then can typecheck or lint the planted bug and report a false result. | PROPOSE FIX | Fixed: the record is written before the first run, so every other job refuses until mutate ends. Test added. |
| F3 | low | Correctness: when the second test run throws and the file was edited meanwhile, the message saying the file was left alone and where its original was saved is lost. | PROPOSE FIX | Fixed: the error carries that message. Test added. |
| F4 | low | Correctness: a hard kill while the planted-bug record is being written leaves broken JSON that makes every quick_check job exit 2 until the file is deleted by hand. | PROPOSE FIX | Fixed: written to a temporary file and renamed. |
| F5 | low | Correctness: `test .` is accepted, runs the whole suite, then fails with 'No test file ran under: ' and a blank name. | PROPOSE FIX | Fixed: the repo itself matches any test file that ran. Test added. |
| F6 | low | Correctness: the rejected-words scan misses a phrase split by a JSX `{' '}`, because a literal space is read as `${}`. | PROPOSE FIX | Fixed: a string in braces is read as the text it holds. Control added. |
