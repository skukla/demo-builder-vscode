# Resolution of review di-43-older-records-and-create

Date: 2026-12-09
Reviewer: rptc:code-review-agent
Model: opus
Scope: src/features/data-installer/services/demoBuilderEngine/adoptedObjects.ts, src/features/data-installer/services/demoBuilderEngine/categoriesKind.ts, src/features/data-installer/services/demoBuilderEngine/engine.ts, src/features/data-installer/services/demoBuilderEngine/installRecord.ts, tests/features/data-installer/services/demoBuilderEngine/engine-saveThenUninstall.test.ts, tests/features/data-installer/services/demoBuilderEngine/engineDemo.testUtils.ts

5 findings.

| Finding | Severity | Claim | Verdict | Note |
|---|---|---|---|---|
| F1 | medium | Request: only parents of picked categories are kept as the store's; categories a picked product sits in, and attribute sets, that a Create save pulled in are still read as the SC's on reinstall when the SC also picked rows of that type, so an uninstall can offer to delete what the store had before. | PROPOSE FIX | The owner's rule ('never offer to delete something the store really had before') covers everything a Create save pulls in. kindsListedWhole now counts a type only when the record holds a hashed row of it the engine made: a type with only the store's rows (Create's picks) is not listed whole, so a picked product's categories and its attribute set are found as the store's again. New test 'keeps the category a picked product sits in as the store's' failed first. aboveRecorded stays for a Create record that later holds an engine-made category; its own new test fails without it. |
| F2 | medium | Correctness: a replace with another version carries an older record's rows onto a record stamped now, so kindsListedWhole trusts it as fully listed, which gets around the date rule and the exemption updates have. | DECLINE | Declined only because the filing tool sends a 'there before' finding to the backlog. It was made by this branch's earlier unmerged commit (5375afd5d) for DI-43, and is fixed in this same change anyway. foundCameAfter now treats a replace like an update: the record a replace hands on lists no type whole. New test 'keeps what the store had of the newer version's new rows as the store's' failed first. |
| F3 | low | Correctness: the comment says a record an older build started is never read as fully listed, but a pre-beta.153 build run after 2026-11-20 stamps a date after the cutoff. | PROPOSE FIX | Comment reworded: the record keeps no build, only its date, so an older build run after the release dates its record after it, and that record is read as whole (the date rule the owner chose accepts this). |
| F4 | low | Correctness: the safety check that the Create record does not list the parent can never fail, because JSON.stringify writes no space after the colon. | PROPOSE FIX | The control now checks the record's ids equal only the pick, and that the saved datapack holds the parent. |
| F5 | low | Fit: LISTED_WHOLE_SINCE is exported but nothing imports it. | PROPOSE FIX | LISTED_WHOLE_SINCE is no longer exported. |
