---
id: EDS-136
kind: fix
area: eds
needs: []
value: high
status: backlog
---

# A creation that ran twice forgets which blocks a library added, so the library can't be removed

Filed 2026-12-14, found walking beta.155 test 1.4 on a fresh Starter storefront.

What happened: the storefront's first creation run added the blocks of Demo Builder Blocks and the
Demo Team library, then stopped on a code publish timeout. The second run found every block already in
the repository ("All 55 blocks already present in destination or removed by hand — nothing to add") and
wrote the project's library record from that empty copy. The record kept Demo Builder Blocks with
`blockIds: []` and lost the Demo Team library altogether.

Later, unticking Demo Team in Configure and saving removed nothing: "Removed 0 block(s) of Demo Team
Block Collection; left 0 in place". The window still ended with a green tick and "Republished", with
the line "Demo Team Block Collection had no blocks left to remove." All of the library's blocks stayed
in the repository and the palette.

Where: `storefrontSetupPhase2.ts` (`withEveryLibraryRecorded` records a library it copied nothing for
with no blocks) and `blockCollectionHelpers.ts` (a library whose blocks are all already present gets
no version entry). Removal (`blockLibraryRemoval.ts`) deletes only blocks the record names, by design,
so a run that copies nothing makes the library impossible to remove.

Not yet known: why Demo Team is missing from the record entirely rather than recorded with no blocks.

Proposal:

1. A run of setup over the project's own earlier attempt keeps the record that attempt made (or the
   first attempt saves its record before a later step can fail).
2. A block already in the repository that is byte-identical to the library's copy counts as the
   library's: that is the positive proof removal needs.
3. A removal that removed nothing while the library's blocks are still in the repository says so, not
   green "Republished".

Test: creation that fails after the block copy, run again, then the library unticked: its blocks go.

**A reset does not repair it (2026-12-14, test 1.5):** `reset_project` on the same storefront
re-installed the blocks from both libraries ("Re-installing blocks from 2 libraries") and left the
record as it was, both libraries with `blockIds: []`. `edsResetRepoHelper.ts` only drops libraries it
could not read; it never records what the reset copied. So a reset, which should bring a storefront
back to a known state, keeps the broken record. The fix should record the reset's copy too.
