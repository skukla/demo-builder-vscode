---
id: PL-134
kind: fix
area: platform
needs: []
value: low
status: backlog
---

# A backend card's note can read "Not available for " with no brand name

Filed 2026-12-06 by the mutation loop (PL-107), while strengthening the CommerceStep tests.

`src/features/project-creation/ui/steps/commerceStepBodies.tsx:57` writes
`note={available ? undefined : \`Not available for ${pkgName}\`}`, and `CommerceStep.tsx`
sets `pkgName = pkg?.name ?? ''`. When the chosen brand is not in the demo-package catalog
(for example a project whose package was removed, opened through Edit), every unavailable
backend card shows the sentence cut off after "for".

The loop did not pin this in a test: pinning it would lock in the broken sentence.

**Recommendation:** when there is no brand name, show "Not Available" with no "for" (or no
note at all), and add the test the loop left out (the mutant on `CommerceStep.tsx:225`).
Not yet seen live; the case is reachable only when the brand is missing from the catalog.
