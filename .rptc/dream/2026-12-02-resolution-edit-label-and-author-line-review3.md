# Resolution of review edit-label-and-author-line-review3

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/evaluation-mode/battery/run.mjs, scripts/mutation-equivalents.ledger.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: restoreMemory reports that the agent wrote to memory whenever a folder had no memory directory before the run and has one after, even if that directory is empty, so a prompt in a fresh project is falsely reported, and so is every later prompt there because the restore deletes the directory again. | PROPOSE FIX | Done: a missing and an empty folder read the same, in one comparison for both cases. Run against a throwaway home folder: an empty folder made by the run reports nothing. |
