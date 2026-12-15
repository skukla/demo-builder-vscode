---
id: EDS-137
kind: chore
area: eds
needs: []
value: low
status: backlog
---

# "Are these two the same GitHub repository?" is written in several places

Filed 2026-12-14, from the code review of EDS-136 (finding F3, there before the change).

The case-insensitive owner/repo comparison exists as:

- `sameRepo` in `src/features/updates/services/blockLibraryPlan.ts`, exported and used by the
  updates, dashboard and agent-tool block library code;
- `sameSource` in `src/features/eds/services/blockLibraryRecording.ts` (moved there from
  `storefrontSetupPhase2.ts` by EDS-136);
- `sameRepository` in `src/features/eds/services/storefront/storefrontProvenance.ts` and in
  `src/features/dashboard/ui/configure/hooks/useBlockLibrarySelection.ts` (check whether these
  two compare the same way before merging them).

Why not fixed in EDS-136: reusing `sameRepo` from eds services would make them import
`blockLibraryPlan.ts`, which imports the eds handler service cache (`edsServiceCache`), a
dependency running from eds services back up into updates and handlers. The fix is to move one
comparison down to a module both features can import (eds services or `core/`), point every
caller at it, and delete the others.
