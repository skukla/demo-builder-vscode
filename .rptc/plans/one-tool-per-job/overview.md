# One tool per job (owner yes, 2026-12-16)

Three of the five "two tools do one job" tidy-ups live in this repo.

## Verified before building

- `package.json` `gate` runs `lint`, `typecheck:tests`, `validate:tsc-blindspots`,
  `validate:test-file-sizes` and `validate:source-duplication`. The pipeline's `checks`
  tool runs exactly `npm run gate`.
- The dev-pipeline shell guard (`lib/skip_checks.py`, called from `claude/shell_guard.py`)
  refuses `git push --no-verify` in every shape the repo rule's proof covers (run through
  `skip_checks.hit` and once through the real hook entry: exit 2 blocked, exit 0 for a plain
  push as the control). The plugin's `tests/3n-shell-guard.test.sh` passes.
- The repo rule also blocked `git push -n`. For `git push`, `-n` is `--dry-run`
  (`git push -h`), not a skip, so dropping it loses no protection.

## Steps

1. **Four gate checks.** Map `lint`, `typecheck:tests`, `validate:tsc-blindspots`,
   `validate:test-file-sizes` to `null` in `RUN_FOR_TOOLBOX` (`tests/sop/toolboxTools.ts`),
   the existing way to say "instrument, not a toolbox tool", with the reason. Registry
   entries stay (they are still instruments CI runs).
2. **Duplication.** Same for `code-duplication-scan`; the skill and its periodic sweep row stay.
3. Regenerate the `tools:` block from the generator (no hand edits), fix `docs/map/pieces.json`.
4. Reword "Every instrument with a command is also a toolbox tool" in `CLAUDE.md` and the
   handbook together.
5. **--no-verify.** Delete `21-push-no-verify.rule` + `.proof.sh`, its probe in
   `tests/hooks/router.test.ts`, its pre-filter token in `router.sh`, the dead message line in
   the other proofs' `fired_rule`, its `pieces.json` paths; point the handbook convention at
   the pipeline guard and regenerate `conventions.md`.
6. Checks once, one review, commit on the branch.
