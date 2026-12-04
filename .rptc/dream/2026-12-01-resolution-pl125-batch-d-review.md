# Resolution of review pl125-batch-d-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: docs/README.md, docs/architecture/error-handling.md, docs/architecture/overview.md, docs/development/sop/consistency-patterns.md, docs/development/sop/dialog-design.md, docs/development/sop/testing-guide.md, docs/systems/ai-agents.md, docs/systems/data-installer.md, docs/systems/mcp-server.md, docs/testing/test-file-splitting-playbook.md, docs/troubleshooting/adobe-cli-timeouts.md, tests/sop/hand-counts.ledger.json

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the number was dropped but the list it introduced is still false; only three of the six named modules run aio console org/workspace list (pre-existing, but the plan says fix a stale list in the same commit). | PROPOSE FIX | Checked by grep: only diagnosticsChecks.ts, adobeOrgReads.ts and adobeWorkspaceReads.ts run the command. The sentence now names those three and says authenticationService.ts reaches it through getOrganizations(). |
| F2 | medium | Correctness: the index still says dialog-design has 'five layouts', but there are six, and this same change adds the sixth (Steps) to dialog-design.md (pre-existing, in a batch-d file). | PROPOSE FIX | Now 'the layouts and the noise test'. |
| F3 | low | Correctness: 'the full set is the tools that declare confirmName under src/features/ai/server/' catches more than the extra-strict tools. | PROPOSE FIX | Now points at the generated mcp-tools.md ('search it for confirmName'), whose descriptions name the tools that require the echo. |
| F4 | low | Fit: 'When this was written' replaces a count with an undated past tense, where handbook section 10 says to date the number; the rewrap also left over-long prose lines here and at error-handling.md:19. | PROPOSE FIX | Now 'On 2026-08-30, four of the five areas already had one'; README, error-handling.md and ai-agents.md rewrapped to the surrounding width. Also dated data-installer.md's '23 entries' from git blame (2026-10-01), which the reviewer listed as needing context. |
