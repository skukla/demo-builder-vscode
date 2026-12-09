# Resolution of review updates-questions-under-row

Date: 2026-12-05
Reviewer: ?
Model: opus
Scope: src/core/vscode/operationPrompt.ts, src/features/updates/handlers/updateQuestionsInModal.ts, tests/core/vscode/operationPrompt.test.ts, tests/features/updates/handlers/updateQuestionsInModal.test.ts

2 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | low | Request fidelity, partial. 'Stop the Demo to Update It?' is not asked under its update row. It appears at the top of the list, because no row is running yet when it is asked. | DECLINE | Correct, and acceptable for this change: the question no longer takes the window, the list stays in view, and its sentence names the project. Putting it under a row would mean starting that project's row before asking, a change to the run's order. Told to the owner in the reply. |
| F2 | low | The new doc comment says the heading is left out in a window running a list; the code leaves it out in every hosting window, including the progress window, which has no list. | PROPOSE FIX | Reworded the comment: every hosting window gets the question without its heading, so set the flag only for a window that runs a list. Applied. |
