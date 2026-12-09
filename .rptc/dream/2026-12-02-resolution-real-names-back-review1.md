# Resolution of review real-names-back-review1

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/evaluation-mode/battery/prompts.json

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Fit: the `why` note on the pin prompt (and on lines 737, 755, 765 and 774) describes a harness behaviour that was removed on 2026-11-21; this was there before the change. | PROPOSE FIX | Done: all five notes say the agent runs inside the scratch folder, its connection scoped to it. The note on cwd:project is corrected too. |
