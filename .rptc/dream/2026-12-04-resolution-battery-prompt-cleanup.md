# Resolution of review battery-prompt-cleanup

Date: 2026-12-04
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/evaluation-mode/battery/run.mjs, .rptc/plans/evaluation-mode/battery/tier2-harness.mjs, .rptc/plans/evaluation-mode/battery/prompts.json, .rptc/plans/evaluation-mode/battery/tier2-writes.txt, scripts/mutation-equivalents.ledger.json

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: restore() promises never to throw, but it now spawns a process through callTool with no 'error' handler, so a failed spawn crashes the run before any restore note is printed. | PROPOSE FIX | callTool rejects on a failed spawn and on a line that is not JSON. |
| F2 | low | Correctness: the new stop when no project is open also refuses runs whose selected prompts all start inside a project folder and do not need an open project. | PROPOSE FIX | The stop applies only when a selected prompt has no folder of its own. |
| F3 | low | Fit: the harness header still says nothing global changes and nothing has to be put back, which the cleanup added by this change contradicts. | PROPOSE FIX | The header now speaks of the open project only. |
| F4 | low | Fit: the design doc still says save_ai_prompt writes the scratch project's manifest and is undone by the scratch reset, and its note of what changed since does not correct it. | PROPOSE FIX | The design's note of what changed names the prompt library. |
