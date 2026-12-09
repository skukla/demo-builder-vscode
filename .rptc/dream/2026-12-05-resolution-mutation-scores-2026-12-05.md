# Resolution of review mutation-scores-2026-12-05

Date: 2026-12-05
Reviewer: rptc:code-review-agent
Model: opus
Scope: .pipeline.yaml, reports/mutation/baseline.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the fix drops the mutation-re-measure date that the owner's request said the run recorded and asked to have committed with the new scores. | PROPOSE FIX | Restored the script-written last: 2026-12-05 line; the diff is byte-identical to the first reviewed diff, which had no findings. |
| F2 | medium | Fit: removing a script-written last: date is a hand edit, which the release skill forbids. | PROPOSE FIX | Hand edit undone. The honest-date fix goes into scripts/mutationSweep.mjs (record only when the stale queue empties), as its own reviewed change. |
| F3 | medium | Correctness: without the date the check reads as never run, so every release is blocked until it runs again, and the next full overnight run writes the date back anyway, so the stated goal is not met. | PROPOSE FIX | Line restored; the script rule at scripts/mutationSweep.mjs:296 will be changed separately so the date means the stale list is finished. |
