---
id: DI-28
kind: feature
area: data-installer
needs: []
value: med
status: backlog
---

# The result window's outcome line is the data installer's last unmarked sentence

Filed 2026-12-01. Left over from PL-124 slice 5 step 1 (`85f67f953`).

## The problem

`src/features/data-installer/ui/components/datapackResultWords.tsx:46` is the last `notYetPlain`
in the data installer: `outcome: notYetPlain(resultOutcome(result.title, result.thing))`. The words
are ours, but they come from `ResultContent.title`, typed `string` and built by about two dozen
result builders plus core `resultOutcome`. Nothing shows raw text there today. The mark only says
the types cannot prove it.

## Recommendation

Type `ResultContent.title` (and `thing`) as `PlainText` where the builders write them, and make
`resultOutcome` take and return `PlainText`. Then drop the mark. `resultOutcome` lives in core and
other areas use it, so do this with the PL-124 slice that owns those areas (likely the dashboard),
not alone.

## Done when

- No `notYetPlain` under `src/features/data-installer/`.
- The debt ceiling drops by one, with a dated line.
