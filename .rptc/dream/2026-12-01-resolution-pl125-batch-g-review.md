# Resolution of review pl125-batch-g-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: .claude/hooks/router.sh, .claude/hooks/rules/21-push-no-verify.proof.sh, .claude/hooks/rules/30-reuse-first.proof.sh, .claude/hooks/rules/32-test-authoring.proof.sh, .claude/hooks/rules/33-new-instrument.proof.sh, .claude/hooks/rules/34-css-baseline.proof.sh, .claude/hooks/rules/35-wizard-step.proof.sh, .claude/hooks/rules/36-ai-bundle.proof.sh, .claude/hooks/rules/37-mcp-tool.proof.sh, .claude/hooks/rules/38-webview-handler.proof.sh, .claude/hooks/rules/39-appbuilder-component.proof.sh, .claude/hooks/rules/40-webview-test.proof.sh, .claude/hooks/rules/42-eds-publish.proof.sh, .claude/hooks/rules/43-eds-dropin.proof.sh, .claude/hooks/rules/44-org-context.proof.sh, .claude/hooks/rules/49-god-file.proof.sh, .claude/hooks/rules/49-god-file.rule, .claude/hooks/rules/50-adobe-docs.proof.sh, .claude/hooks/writtenPaths.probe.py, .claude/hooks/writtenPaths.py, esbuild.config.js, eslint.casts.mjs, jest.config.js, jest.focus.config.js, jest.stryker.config.js, scripts/checkAttributionEquality.mjs, scripts/checkMutationBaseline.mjs, scripts/codemod/handler-context-casts.mjs, scripts/codemod/react-fc-to-function.mjs, scripts/convention-proofs.mjs, scripts/dataInstallerDrift.js, scripts/edsDrift.js, scripts/focusModule.mjs, scripts/generate-convention-index.mjs, scripts/measure-ai-guidance.mjs, scripts/mutationScope.mjs, tests/sop/hand-counts.ledger.json

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: an undated present-tense hand count ('A hand-written list of 859 files') remains in a file this batch edited, and it is false today. | PROPOSE FIX | Now 'A hand-written list of files is a list that rots'. |
| F2 | low | Correctness: '~50% boundedness' is an undated measured figure beside a sentence dated 2026-08-24. | PROPOSE FIX | Now 'Counting ceilings alone reported a ~50% boundedness on 2026-08-24 that was simply wrong — that day, 39 of the 46…' (git blame 2026-08-24). |
| F3 | low | Correctness: the edited sentence still calls the sample suite list 'hand-maintained', contradicting the sample config and syncSample (there before the change). | PROPOSE FIX | Now 'its suite list used to be kept by hand, so adding a test file for any of them silently left it out', which is the history syncSample answers. |
| F4 | low | Fit: 'Two rules' became 'A pair of rules', a synonym the scanner misses, on a count the rule allowed to stay. | DECLINE | The sentence is history ('used to sit here'), so the number may stay or go; the rewording keeps the meaning, and 'those two rules' at line 174 still reads correctly after 'a pair of rules'. Restoring 'Two' would leave a scan hit and a ledger row that never clears. |
| F5 | low | Fit: the rewrap leaves a short line in the middle of the docblock paragraph. | PROPOSE FIX | Reflowed to the surrounding width. |
