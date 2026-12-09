---
id: EDS-119
kind: fix
area: eds
needs: []
value: high
status: shipped
---

# Headless create skips a package's native block library

Filed 2026-12-07 from GitHub issue #4 (part 2). Claims below are the reporter's, read
from the minified bundle; they are leads until checked against the source.

An agent's `create_project` (headless) for a package whose block library is native to it
(Bodea Blocks, `nativeForPackages: ["bodea"]` in `block-libraries.json`) installs only the
always-included library. The home page then shows raw block tables and the package's own
blocks 404. The wizard marks native libraries as required, so it is not affected.

Reported cause: the headless builder seeds `selectedBlockLibraries: []`, and the storefront
setup adds `alwaysIncluded` libraries but not `nativeForPackages` ones. Configure then shows
the native library ticked because it reads the package definition, not what was installed.

Fix for beta.154: creation and regeneration must agree on the same library set for both
doors (wizard and agent). Find the one place that decides it and use it in both.

## Shipped so far

- 2026-12-07  projectBlockLibraries (was withAlwaysIncludedBlockLibraries, blockLibraryLoader.ts) now adds the package's native libraries too. Every path reads it: storefront setup for both doors, reset, refresh, Check for Updates and removal, so an existing agent-made Bodea project is offered Bodea Blocks by Check for Updates.
- 2026-12-09  Released in v1.0.0-beta.154
