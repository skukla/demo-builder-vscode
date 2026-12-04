---
id: DI-39
kind: fix
area: data-installer
needs: []
value: high
status: active
---

# After an uninstall that kept something, uninstalling again asks about changes the uninstall made

Filed 2026-12-04, seen live while walking the beta.154 release tests.

A B2B datapack's uninstall kept its shared catalog, because a company of the SC's was in it. The SC took
that company out and uninstalled again. The answer was CHANGES_NEED_ANSWER: "12 items changed since
install: 2 b2b shared catalog company assignments, and 10 b2b shared catalog categories. Nothing was
uninstalled." Nobody had changed them. The first uninstall had deleted those companies and categories,
and Commerce took their assignments with them. An SC who answers "save" writes a datapack of their own
without those rows.

Wanted: what a removal took out, itself or through Commerce deleting its parent, is not a change by the
SC. The second uninstall goes straight on when nothing else changed. That covers companies, categories,
products and customers in kept containers, and the same path through Clear, Reset, Delete and a switch
to another datapack. The data types in the sentence are named by their own labels.
