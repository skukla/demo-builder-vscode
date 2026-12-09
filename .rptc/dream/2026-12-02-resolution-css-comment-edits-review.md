# Resolution of review css-comment-edits-review

Date: 2026-12-02
Reviewer: rptc:code-review-agent
Model: opus
Scope: scripts/check-css-baseline.mjs, scripts/lib/cssComments.js, scripts/lib/cssComments.d.ts, tests/scripts/cssComments.test.ts

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | high | Correctness: changedBeyondComments runs git with the inherited GIT_DIR, so under the pre-push hook from a worktree its test reads the real repository instead of the temp one and fails, refusing the push. | PROPOSE FIX | Fixed: every GIT_* variable is removed first. A test runs it with GIT_DIR pointing elsewhere. |
| F2 | low | Correctness: withoutComments treats non-CSS blanks and the blank that ends a CSS escape as ordinary spacing, so a few real visual changes are read as comment-only and need no capture. | PROPOSE FIX | Fixed: only CSS's own blanks count, and an escape keeps its ending blank. Two test cases added. |
| F3 | low | Correctness: a range git cannot read passes the check with exit 0, which was there before this change. | PROPOSE FIX | Fixed: an unreadable range is refused, and the message says to fetch. |
| F4 | low | Request: a stylesheet changed only in spacing also skips the capture, which was not asked for, and the script reports it as 'changed only in comments'. | PROPOSE FIX | Kept, because removing a comment line changes the spacing around it and spacing draws nothing; the message, header and handbook now say comments or spacing. |
