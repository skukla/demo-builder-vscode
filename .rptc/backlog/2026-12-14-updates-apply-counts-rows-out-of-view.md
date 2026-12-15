---
id: PL-140
kind: fix
area: platform
needs: []
value: med
status: built
---

# The Updates window's Apply count includes ticked rows out of view

Filed 2026-12-14. The owner saw the Updates window's Apply button count ticked updates that were
scrolled out of view, so the number did not match what they could see.

Read 2026-12-14, `src/features/projects-dashboard/ui/components/UpdatesModal.tsx`:

- The count is right. `ListWindow` counts the ticked rows that are not locked, and `apply` in
  `useUpdatesModal.ts` applies exactly those rows (the same filter). Every row is drawn: `groupsOf`
  puts each row in a group and `UpdateList` renders every group. No row is hidden or dropped.
- The list scrolls in a capped box (`scroll-fade--capped`, `min(440px, 55vh)`), and the only cue
  that there is more is the 32px fade at the bottom edge. So Apply can say 7 while 4 boxes show.
  That was the owner's choice on 2026-11-07 (walk F50: "a long list scrolls, no pages, no count"),
  and the module comment says it: "Apply counts every ticked update, seen or not".

So it is visibility, not the count.

Fix built: while any ticked update is scrolled out of view, one line under the list says how many
("2 ticked updates are out of view."). It goes as soon as they are all in view, and is never there
on a list that fits. This relaxes the "no count" part of the 2026-11-07 choice in the one case it
caused confusion; owed: the owner's look.
