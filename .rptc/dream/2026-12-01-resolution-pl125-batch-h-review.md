# Resolution of review pl125-batch-h-review

Date: 2026-12-01
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/CLAUDE.md, src/commands/CLAUDE.md, src/core/CLAUDE.md, src/core/logging/README.md, src/core/ui/CLAUDE.md, src/core/ui/components/CLAUDE.md, src/core/ui/hooks/CLAUDE.md, src/features/CLAUDE.md, src/features/components/README.md, src/features/dashboard/README.md, src/features/data-installer/README.md, src/features/mesh/README.md, src/features/prerequisites/README.md, src/features/projects-dashboard/CLAUDE.md, src/features/sidebar/CLAUDE.md, src/features/updates/README.md, tests/README.md, tests/sop/hand-counts.ledger.json

9 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the edited sentence keeps a stale four-row list of the modules the wizard imports. | PROPOSE FIX | Now 'The main modules the wizard's Datapacks step imports … (the full set is whatever src/features/project-creation/ui/steps/ imports from this feature)'; the import list was confirmed by grep. |
| F2 | medium | Correctness: 'Its writers all land through the ADR-013 seam' makes a universal claim that is false. | PROPOSE FIX | Now 'The project bundle's writers below all land through the ADR-013 hash-and-skip seam'. |
| F3 | low | Correctness: 'A handler map per surface' is imprecise because the dashboard dispatches two maps, and destinationHandlers is dead in production (there before). | PROPOSE FIX | Heading now 'The handler maps and their surfaces', and the aiHandlers row says the dashboard dispatches it beside dashboardHandlers. The dead destinationHandlers map is removed in its own commit on the owner's instruction (2026-12-01). |
| F4 | medium | Correctness: (there before) 'It does not import another feature ... Enforced by eslint' is false and contradicts src/features/CLAUDE.md. | PROPOSE FIX | src/CLAUDE.md now matches features/CLAUDE.md: a feature uses another through its services/, types and config, and this is not enforced (PL-68). |
| F5 | low | Correctness: (there before) 're-export indexes are being retired against a shrink-only ledger' is stale. | PROPOSE FIX | Now 'the re-export indexes were retired, and new ones are banned'. |
| F6 | low | Correctness: (there before) 'the sidebar is the last one still hand-rolling its own' message channel is false today. | PROPOSE FIX | Now 'the sidebar was the last to stop hand-rolling its own (PL-19)'. |
| F7 | low | Correctness: with the count removed, the list of React conventions that fail the build reads as complete but is not. | PROPOSE FIX | The list now includes aria-role and role-supports-aria-props and points at eslint.config.mjs as the list. |
| F8 | low | Correctness: (there before) 'all five GitHub token prefixes' overstates coverage; fine-grained github_pat_ tokens have no pattern. | PROPOSE FIX | The owner chose to fix it now (2026-12-01): the redactor gains a github_pat_ pattern with a test, and the README claim is corrected, in its own commit right after this one. |
| F9 | low | Fit: a rewrapped line is about 115 characters. | PROPOSE FIX | Rewrapped. |
