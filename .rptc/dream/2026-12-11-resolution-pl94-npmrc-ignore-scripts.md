# Resolution of review pl94-npmrc-ignore-scripts

Date: 2026-12-11
Reviewer: rptc:code-review-agent
Model: opus
Scope: package.json, .github/workflows/ci.yml, .npmrc, .vscodeignore

1 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Correctness: removing pretest (and the .npmrc that would block it anyway) stops CI from ever running `npm run compile`, so esbuild build failures no longer fail CI and the built-bundle layer check in tests/sop/stylesheet-bundles.test.ts:257 now passes without checking anything. | PROPOSE FIX | Fixed: ci.yml gains a Build step (npm run compile) before Test, so CI builds on every push as pretest did, and the built-bundle checks read a real dist/. Checked: ci.yml was the only npm test caller; no other workflow or hook ran pretest or postinstall. |
