# Resolution of review pl-123-chat-open-pictures

Date: 2026-12-03
Reviewer: rptc:code-review-agent
Model: opus
Scope: .rptc/plans/chat-open-layouts/chat-open-layouts.html, .rptc/plans/chat-open-layouts/dashboard-option-a-one-row.png, .rptc/plans/chat-open-layouts/dashboard-option-b-two-full-rows.png, .rptc/plans/chat-open-layouts/dashboard-option-c-tiles-down-the-side.png

4 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: the recommended option A does not tell the owner that starting or stopping a local demo between 1108 and 1319 pixels changes the shape of every tile, and options B and C also leave out that they rearrange at that moment. | PROPOSE FIX | Each option now says what happens at 1280 when a local demo starts; A names a way to avoid it. |
| F2 | low | Request: the rows view of Projects has no picture and is missing from the page's list of screens without one. | PROPOSE FIX | Projects, as Rows is pictured at the four widths. |
| F3 | low | Correctness: option B's rule 'Three tiles across below 1108' is wrong for six tiles, which are three across up to 1319. | PROPOSE FIX | Option B gives both widths. |
| F4 | low | Fit: the page labels the wizard 'New Project', but its wizard pictures are of an import and are headed 'Import Project', and the page never says so. | PROPOSE FIX | The page says Create Demo Project, and that the pictures start from an imported project. |
