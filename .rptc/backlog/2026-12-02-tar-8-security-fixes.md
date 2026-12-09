---
id: PL-127
kind: fix
area: platform
needs: []
value: med
status: shipped
---

# Move the testing tool's `tar` to a patched version

Filed 2026-12-02, on the owner's word, after a push printed GitHub's warning (Dependabot alert 251,
high, on `package-lock.json`).

## What it is

`tar` unpacks archives. It comes in only through `vscode-extension-tester`, the tool that drives a
real VS Code in `tests/ui/run.mjs` (`npm ls tar`, 2026-12-02). `npm audit --omit=dev` does not list
it, so it is not in the production packages. The tester makes one call, `tar.x({ file, cwd, chmod })`
in its `out/util/unpack.js`. The alert's own text says that asynchronous, file-based call is
unaffected. The alert is worth closing anyway: GitHub lists many more advisories on `tar` 7,
published 2026-12-01 and 2026-12-02, and they were not read one by one.

## The fix

An `overrides` entry, `"tar@>=7 <8.0.2": "8.0.2"`, like the ones `297849d2d` added. Moving the tester
does not help: its latest release, 8.30.0, asks for `tar` `^7.5.23`.

8.0.2, and neither of its neighbours:

- The alert names 8.0.0, but GHSA-7c32-79xj-j3jp is fixed only in 8.0.2.
- 8.0.5 was published the day this was filed. 8.0.2 (2026-11-28) is the oldest version that every
  listed advisory calls fixed, and [[PL-94]] asks for a wait before taking a newly published version.

## Checked

`tar` 8 is a new API, so the tester's own `Unpack.unpack` was run on a real `.tar.gz` with each
version (macOS, Node 24). Both kept the executable bit and the symlink, the unpacked program ran, and
both refused a damaged archive with the same error. The UI tests were not run.

The override can go when the tester asks for `tar` 8 itself.

## Shipped so far

- 2026-12-09  Released in v1.0.0-beta.154
