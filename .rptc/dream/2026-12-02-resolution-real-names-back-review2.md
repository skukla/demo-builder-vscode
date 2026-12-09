# Resolution of review real-names-back-review2

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/evaluation-mode/battery/prompts.json

3 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Correctness: the pin prompt's rewritten `why` note still says the pin is "a globalState display flag", but it is saved in the project's manifest; this was there before the change. | PROPOSE FIX | Done in both files. |
| F2 | low | Correctness: the export prompt's rewritten `why` note still calls export_project_settings "THE secrets-finding tool" that is safe only because the project is scratch, but the export has carried no credential since 2026-10-03; this was there before the change. | PROPOSE FIX | Done, with the same claim in run.mjs, tier2-harness.mjs and tier2-writes.txt. |
| F3 | low | Fit: the removed current-project flip that the five notes were corrected for is still described as current in tier2-writes.txt and in the set_current_project reason in unprompted-baseline.json; this was there before the change. | PROPOSE FIX | Done: both say how the run is scoped now, and set_current_project has a true reason for having no prompt. |
