/**
 * No sentence states how many of something the repo has NOW (PL-125, owner 2026-12-01: "No count
 * anywhere should be hand maintained"). Name the source, link the generated index, or date the
 * number. A hit fails even when the number is right: the rule is "not typed", not "not wrong".
 *
 * This replaces the suites that PINNED prose counts by matching them to the disk. A pin makes
 * every change to the counted thing a hunt for each sentence that states it; banning the number
 * removes the sentence's reason to change. A suite like this one, `counted-claims.test.ts`, was
 * deleted on 2026-09-08 as a duplicate of a pin (`.claude/hooks/rules/31-registry-dir.rule`
 * records it); this one bans instead of matching, and the pins it would have duplicated were
 * removed in PL-125 step 1, so it duplicates nothing.
 *
 * What counts as a hit, and which files are read, is `scripts/lib/handCounts.js` (`scanRepo`,
 * `scansFor`), tested with planted cases in `tests/scripts/handCounts.test.ts`.
 *
 * SHRINK-ONLY. The counts already in the repo when this landed are a per-file worklist in
 * `hand-counts.ledger.json`: a file may lower its count or leave the ledger, never rise, and a
 * file not listed may have none. The ledger is cleared in batches and then deleted (PL-125 steps 4
 * and 5). `DELIBERATE` below is what stays: a count of something this repo cannot read, with the
 * reason it is typed.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { ledgerKeys, scanRepo } from '../../scripts/lib/handCounts';
import { workingTreeFiles } from './architectureScan';

const ROOT = join(__dirname, '..', '..');
const LEDGER = join(__dirname, 'hand-counts.ledger.json');

/**
 * Counts that are typed on purpose, by file, as `"<cardinal> <noun>"` exactly as the scan reports
 * them, each with its reason. For a count of something outside this repo (another product's list,
 * a measured population), never for a list the repo holds: that gets named or linked instead.
 */
const DELIBERATE: Readonly<Record<string, ReadonlyArray<{ count: string; reason: string }>>> = {};

const ledger = JSON.parse(readFileSync(LEDGER, 'utf8')) as { ceilings: Record<string, number> };
const hits = scanRepo(workingTreeFiles(), (file) => readFileSync(join(ROOT, file), 'utf8'), {
    ledgerKeys: ledgerKeys(ROOT),
});
const label = (h: { cardinal: string; noun: string }): string => `${h.cardinal} ${h.noun}`;
type Hit = (typeof hits)[number];

/**
 * The hits no DELIBERATE row excuses, and the rows left over. Each row excuses ONE hit, so a second
 * copy of the same count typed into the same file is still caught.
 */
function excuse(
    found: readonly Hit[],
    deliberate: typeof DELIBERATE
): { live: Hit[]; unused: Map<string, number> } {
    const unused = new Map<string, number>();
    for (const [file, rows] of Object.entries(deliberate)) {
        for (const d of rows) {
            const key = `${file}: "${d.count}"`;
            unused.set(key, (unused.get(key) ?? 0) + 1);
        }
    }
    const live = found.filter((h) => {
        const key = `${h.file}: "${label(h)}"`;
        const left = unused.get(key) ?? 0;
        if (left > 0) unused.set(key, left - 1);
        return left === 0;
    });
    return { live, unused };
}

const { live, unused } = excuse(hits, DELIBERATE);

const counts = new Map<string, number>();
for (const h of live) counts.set(h.file, (counts.get(h.file) ?? 0) + 1);

describe('no hand-typed count of what the repo has now', () => {
    it('CONTROL: the file list reaches the docs, and the scan finds a planted count', () => {
        expect(workingTreeFiles('docs/development/handbook.md')).toHaveLength(1);
        expect(scanRepo(['docs/x.md'], () => 'There are 22 hook rules.')).toHaveLength(1);
        expect(hits.length).toBeGreaterThan(0);
    });

    it('no file has more hand-typed counts than its ceiling, and an unlisted file has none', () => {
        const over = [...counts]
            .filter(([file, n]) => n > (ledger.ceilings[file] ?? 0))
            .map(([file, n]) =>
                [
                    `${file}: ${n} (ceiling ${ledger.ceilings[file] ?? 0})`,
                    ...live
                        .filter((h) => h.file === file)
                        .map((h) => `  line ${h.line}, "${label(h)}" in: ${h.text}`),
                ].join('\n')
            );
        // Name where the number comes from, link the generated index, or date it. Most
        // sentences read fine with the number simply dropped.
        expect(over).toStrictEqual([]);
    });

    it('the ledger only shrinks: no ceiling stands above the count on disk', () => {
        const stale = Object.entries(ledger.ceilings)
            .filter(([file, ceiling]) => (counts.get(file) ?? 0) < ceiling)
            .map(
                ([file, ceiling]) => `${file}: ceiling ${ceiling}, on disk ${counts.get(file) ?? 0}`
            );
        // A ceiling above the real count is room for a new count nobody chose. Lower it, or
        // delete the row at zero.
        expect(stale).toStrictEqual([]);
    });

    it('every DELIBERATE row still excuses a count in its file', () => {
        // A row left over after every hit was matched names a count that is gone: delete it.
        const gone = [...unused]
            .filter(([, left]) => left > 0)
            .map(([key, left]) => `${key} (${left} unmatched)`);
        expect(gone).toStrictEqual([]);
    });

    it('CONTROL: a DELIBERATE row excuses one copy of its count, not every copy', () => {
        const planted = scanRepo(['docs/x.md'], () =>
            ['There are 22 hook rules.', '', 'Again, 22 hook rules.'].join('\n')
        );
        const one = { 'docs/x.md': [{ count: '22 hook rules', reason: 'planted' }] };
        expect(excuse(planted, one).live).toHaveLength(1);
        const gone = { 'docs/x.md': [{ count: '37 skills', reason: 'planted' }] };
        expect([...excuse(planted, gone).unused]).toStrictEqual([['docs/x.md: "37 skills"', 1]]);
    });
});
