/**
 * Rules stated in BOTH `CLAUDE.md` and the handbook must still be stated in both.
 *
 * WHY THIS IS NOT "DE-DUPLICATE THEM". The obvious reading of two documents
 * carrying the same rule is that one copy should go. That is wrong here, and the
 * reason is mechanical rather than editorial:
 *
 *   - `CLAUDE.md` is loaded into every agent session automatically. It is what
 *     actually steers the work.
 *   - `docs/development/handbook.md` is not loaded. It is what a human reads to
 *     understand the codebase.
 *
 * Delete the rule from CLAUDE.md and agents stop seeing it. Delete it from the
 * handbook and it stops being explained. The duplication is doing a job.
 *
 * What was genuinely broken is that nothing connected the two, so an edit to one
 * left the other quietly stale — the same failure this repo has now found in a
 * backlog index, an ADR table, and a hook pre-filter. So the pairs are pinned.
 *
 * WHAT THIS CANNOT DO: it proves both documents still state the rule, not that
 * they say the same thing about it. Two probes matching is evidence the rule
 * survived an edit, not that the wording stayed in agreement. Reading them is
 * still a release-cut job.
 */
import { execSync } from 'child_process';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { AI_BUNDLE_SEAMS } from '../../scripts/lib/handCounts';

const ROOT = join(__dirname, '..', '..');
/**
 * Whitespace-flattened, because both documents wrap prose at ~95 columns and a
 * rule's sentence is routinely split across lines — with a `> ` quote marker in
 * the middle of it in the handbook. Matching raw text makes the check fail on
 * reflow, which is noise rather than signal.
 */
const flatten = (name: string): string =>
    readFileSync(join(ROOT, name), 'utf8')
        .toLowerCase()
        .replace(/\n>\s*/g, ' ')
        .replace(/\s+/g, ' ');

const CLAUDE_MD = flatten('CLAUDE.md');
const HANDBOOK = flatten('docs/development/handbook.md');

/**
 * One row per rule that BOTH documents state. Each side is a distinctive phrase
 * from that document's own wording — they differ on purpose, because the two are
 * written for different readers and must be allowed to.
 *
 * Adding a rule to both documents means adding a row. Removing it from one means
 * removing the row, which is the moment to decide whether it should also leave
 * the other.
 */
const PAIRED: ReadonlyArray<{ rule: string; claudeMd: string; handbook: string }> = [
    // Added 2026-11-02: the owner's call over Spectrum, which an agent would otherwise "correct".
    {
        rule: 'what names a thing is Title Case',
        claudeMd: 'what names a thing is title case',
        handbook: 'what names a thing is title case',
    },
    // Added 2026-08-30. These three verification rules lived ONLY in CLAUDE.md, so an
    // agent saw them every session and a human reader never met them explained. The
    // first of them was violated the same day it was paired: a status summary reported
    // two tracks of shipped work as "not started" because it grepped for a label rather
    // than for the work. Pairing does not prevent that — the rule was in context and was
    // not applied — but a rule that steers the work belongs in both documents, and
    // unpaired it was also unpinned.
    // Added 2026-08-31. React's own conventions were enforced by eslint but stated in
    // neither document — hooks correctness appeared in exactly one ADR and nowhere a
    // person or an agent would meet it. This rule is the one React footgun in this
    // codebase that NO tool catches: exhaustive-deps reads the dependency array inside
    // the hook and cannot see across the prop boundary to the caller.
    {
        rule: 'a value passed into a hook is stable across renders',
        claudeMd: 'must be stable across renders',
        handbook: 'no inline array, object or arrow literal as a prop',
    },
    {
        rule: 'a control proves the tool works, not that you aimed it right',
        claudeMd: 'not that you aimed it right',
        handbook: 'say where the answer would be if it existed',
    },
    {
        rule: 'a named field is a lead, not a finding',
        claudeMd: 'is a lead, not a finding',
        handbook: 'read the source before it becomes a finding',
    },
    {
        rule: 'never publish an identifier you have not read from the source',
        claudeMd: 'never publish an identifier you have not read',
        handbook: 'never publish an identifier you have not read from the source',
    },
    {
        rule: 'a cast in argument position is a silenced type error',
        claudeMd: 'a cast at a call boundary is a silenced type error',
        handbook: 'never pass an argument as `any` or `never`',
    },
    {
        rule: 'a shape the compiler cannot read will be invented',
        claudeMd: 'will be invented',
        handbook: 'lives in a typechecked file and is typed to the real interface',
    },
    {
        rule: 'a comment about another module is a claim',
        claudeMd: 'another module does is a claim',
        handbook: 'must cite the code that makes it true',
    },
    {
        rule: 'name the falsifying command before naming a cause',
        claudeMd: 'name the command that would falsify it',
        handbook: 'name the command that would prove you wrong',
    },
    {
        rule: 'an exit code read through a pipe is not a check',
        claudeMd: 'is not a check',
        handbook: 'capture an exit code in a variable',
    },
    {
        rule: 'quote glob arguments in zsh',
        claudeMd: 'quote glob arguments in zsh',
        handbook: 'quote glob arguments',
    },
    {
        rule: 'a nothing-found result needs a positive control',
        claudeMd: 'positive control',
        handbook: 'declares a control',
    },
    // Added 2026-12-01 (PL-125): the owner's rule that no count is hand-maintained.
    {
        rule: 'no hand-typed count of what the repo has now',
        claudeMd: 'never type how many of something the repo has',
        handbook: 'no sentence states how many of something the repo has now',
    },
];

/*
 * The prose counts that used to be pinned here (stacks, demo packages, the convention totals,
 * ai-context-authoring's skill counts, "four seams", the bundle count, "three sub-steps") were
 * removed with the numbers on 2026-12-01 (PL-125 step 1); `no-hand-counts.test.ts` bans a typed
 * count rather than matching it. What stays below checks NAMES: the bundle list against
 * the build config in both directions; the area ids pinned exactly at the source, with the doc
 * required to name each (one way); and the seam names (a hand-kept list) one way only.
 */

describe('every skill the writer can deliver has a template', () => {
    const AI_TS = readFileSync(join(ROOT, 'src/types/ai.ts'), 'utf8');

    /** Names inside an `export const NAME = [ ... ] as const` array literal. */
    const arrayNames = (constName: string): string[] => {
        const block = AI_TS.split(`${constName} = [`)[1]?.split(']')[0] ?? '';
        return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    };

    const alwaysOn = arrayNames('DEMO_BUILDER_ALWAYS_ON_SKILLS');

    it('CONTROL: the always-on list parses and is non-empty', () => {
        expect(alwaysOn.length).toBeGreaterThan(0);
    });

    it('ships a template file for every skill the writer can deliver', () => {
        const templates = readdirSync(join(ROOT, 'src/features/project-creation/templates/skills'))
            .filter((f) => f.endsWith('.md'))
            .map((f) => f.replace(/\.md$/, ''))
            .sort();
        const declared = [...alwaysOn, ...arrayNames('DEMO_BUILDER_CONDITIONAL_SKILLS')].sort();
        expect(templates).toEqual(declared);
    });
});

describe('the AI-bundle gate seams named in CLAUDE.md all still exist', () => {
    // "Change all or none" is only useful if the list is the real list. A seam that
    // gets renamed and quietly dropped from the doc turns a change-all-or-none rule
    // into a change-three-of-four rule, which is the exact defect it prevents. The list is the
    // one the hand-count scan reads too (scripts/lib/handCounts.js).
    const SEAMS = AI_BUNDLE_SEAMS;

    it('CONTROL: the seam names are real symbols in src/', () => {
        for (const s of SEAMS) {
            // --untracked: a seam that lives in a file not yet committed is still real (PL-67).
            const hits = execSync(`git grep --untracked -l ${s} -- src | wc -l`, {
                encoding: 'utf8',
                cwd: ROOT,
            }).trim();
            expect({ seam: s, found: Number(hits) > 0 }).toEqual({ seam: s, found: true });
        }
    });

    it('names every seam', () => {
        for (const s of SEAMS) expect(CLAUDE_MD).toContain(s.toLowerCase());
    });
});

describe('the "hit every surface" list names every surface that exists', () => {
    // The list exists to stop a change landing on one path and missing the others.
    // A list that has itself gone stale does the opposite: it tells you that you
    // covered everything while omitting the surface added last month. So its list of
    // webview bundles must equal the build config's, in both directions.
    const CONFIG = readFileSync(join(ROOT, 'esbuild.config.js'), 'utf8');
    const entries = (): string[] => {
        const block = CONFIG.split('WEBVIEW_ENTRIES')[1] ?? '';
        return [...block.slice(0, block.indexOf('};')).matchAll(/^\s{4}(\w+):\s*'/gm)].map(
            (m) => m[1]
        );
    };

    it('CONTROL: the entry map is found and has several entries', () => {
        expect(entries().length).toBeGreaterThan(3);
    });

    /** The comma list after "`WEBVIEW_ENTRIES` in `esbuild.config.js`:" in CLAUDE.md. */
    const listedInClaudeMd = (): string[] => {
        const raw = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8').replace(/\s+/g, ' ');
        const list = /`WEBVIEW_ENTRIES` in `esbuild\.config\.js`: ([^.]+)\./.exec(raw)?.[1] ?? '';
        return list
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean);
    };

    it('lists exactly the bundle entries the build config defines', () => {
        expect([...listedInClaudeMd()].sort()).toEqual([...entries()].sort());
    });
});

describe("the glossary's checkable facts match the code they describe", () => {
    // A glossary earns its keep by being RIGHT. This one already caught CLAUDE.md
    // calling `sample-data` an area when it is a step inside the Commerce strip —
    // a fact that had drifted with nothing to notice. The same drift will happen
    // to the glossary unless the checkable part of it is pinned, so it is.
    const AREAS_SRC = readFileSync(
        join(ROOT, 'src/features/project-creation/ui/steps/buildYourProjectAreas.ts'),
        'utf8'
    );
    const areaIds = (): string[] => {
        const block = AREAS_SRC.split('BUILD_AREA_DESCRIPTORS')[1] ?? '';
        return [...block.slice(0, block.indexOf('\n];')).matchAll(/id: '([a-z-]+)'/g)].map(
            (m) => m[1]
        );
    };

    it('CONTROL: the descriptor list is found and non-empty', () => {
        expect(areaIds().length).toBeGreaterThan(1);
    });

    it('names every Build-Your-Project area, and no others', () => {
        // The glossary names the areas, so adding one fails here rather than silently
        // making the doc wrong.
        const ids = areaIds();
        expect(ids).toEqual(['commerce', 'storefront', 'integrations']);
        for (const id of ids) expect(CLAUDE_MD).toContain(id);
    });

    it('does not describe sample-data as an area', () => {
        // The exact drift this check was born from.
        expect(CLAUDE_MD).not.toContain("area id `'sample-data'`");
    });
});

describe('CLAUDE.md and the handbook still agree on the rules they share', () => {
    it('CONTROL: both documents were read and are substantial', () => {
        // Without this, every assertion below passes vacuously on an empty read —
        // which is the exact failure shape these checks exist to catch.
        expect(CLAUDE_MD.length).toBeGreaterThan(5000);
        expect(HANDBOOK.length).toBeGreaterThan(5000);
    });

    it('every paired rule is still stated in BOTH documents', () => {
        expect({
            goneFromClaudeMd: PAIRED.filter((p) => !CLAUDE_MD.includes(p.claudeMd)).map(
                (p) => p.rule
            ),
            goneFromHandbook: PAIRED.filter((p) => !HANDBOOK.includes(p.handbook)).map(
                (p) => p.rule
            ),
        }).toEqual({ goneFromClaudeMd: [], goneFromHandbook: [] });
    });

    it('CONTROL: a probe that should not match, does not', () => {
        // Proves the assertion above is reading the documents rather than matching
        // everything — a substring check that always passes is not a check.
        expect(CLAUDE_MD.includes('a rule nobody has ever written down here')).toBe(false);
        expect(HANDBOOK.includes('a rule nobody has ever written down here')).toBe(false);
    });

    it('the handbook is the document CLAUDE.md points at for conventions', () => {
        // Structural: CLAUDE.md may restate a rule, but a reader who wants the full
        // set must be told where it lives, or the two drift into rival lists.
        expect(readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8')).toContain(
            'docs/development/handbook.md'
        );
    });
});
