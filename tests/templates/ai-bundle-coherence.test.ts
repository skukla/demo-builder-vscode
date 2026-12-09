/**
 * AI-bundle coherence — the agreements between files that nothing else checks.
 *
 * Two defects shipped through a fully green suite in one week because every
 * test asserted the bundle against its own fixtures: six storefront skills
 * that never installed (the copy read a directory that never held them), and
 * the App Builder skill set on projects with no App Builder app. Neither was a
 * logic bug — both were two files DISAGREEING about one fact with no test
 * spanning them. This suite owns those spans.
 *
 * Static invariants only. The live half — do real projects on disk match their
 * shape — is `.claude/skills/ai-bundle-coherence/scan.mjs`, which needs a real
 * installed package and therefore cannot run here.
 *
 * Invariant 1 of the backlog item (skill set follows project shape) is pinned
 * where the gate lives: `skillsWriter.toolGating.test.ts` ("the App Builder
 * skill set follows the work, not the tooling"). Not restated here.
 */

import * as fs from 'fs';
import * as path from 'path';
import { registerViewTools } from '@/features/ai/server/viewTools';
import { BUNDLE_LABELS, SERVER_LABELS } from '@/features/dashboard/ui/components/aiSurfaceNames';
import { SKILL_MCP_TOOL_DEPENDENCIES, DEMO_BUILDER_ALWAYS_ON_SKILLS } from '@/types/ai';

// Read as a FILE, not a module import: the jest moduleNameMapper does not map
// JSON under @/, and this suite is about files agreeing anyway.
const aiDefaults = JSON.parse(
    fs.readFileSync(
        path.join(__dirname, '../../src/features/project-creation/config/ai-defaults.json'),
        'utf-8'
    )
) as { mcpServers: Array<{ id: string }> };
const AI_DEFAULT_IDS = new Set(aiDefaults.mcpServers.map((e) => e.id));

describe('skill→tool dependencies name real ai-defaults entries', () => {
    // The gating chain resolves these ids against what ai-defaults installed.
    // Rename an entry and every dependent skill silently changes delivery
    // behaviour — no compiler error, no test, until now.
    it('every declared dependency id exists in ai-defaults.json', () => {
        const unknown = Object.entries(SKILL_MCP_TOOL_DEPENDENCIES)
            .filter(([, id]) => !AI_DEFAULT_IDS.has(id))
            .map(([skill, id]) => `${skill} -> ${id}`);
        expect(unknown).toStrictEqual([]);
    });

    it('every dependent skill is a declared always-on skill', () => {
        const names = new Set<string>(DEMO_BUILDER_ALWAYS_ON_SKILLS);
        const orphans = Object.keys(SKILL_MCP_TOOL_DEPENDENCIES).filter((f) => !names.has(f));
        expect(orphans).toStrictEqual([]);
    });
});

describe('the writer and the modal agree on bundle prefixes', () => {
    // skillsWriter stamps `<prefix>-<skill>/` directories; AiSkillsList keys
    // its group labels on the same prefixes. They live three features apart
    // and nothing ties them: a writer prefix the modal does not know renders
    // an unlabeled "Adobe" group, and a modal key no writer produces is a
    // label for nothing.
    const writerSource = fs.readFileSync(
        path.join(
            __dirname,
            '../../src/features/project-creation/services/aiBundle/skillsWriter.ts'
        ),
        'utf-8'
    );
    // The prefix argument always sits on the line immediately before
    // `writer,` in a copyAdobeSkillBundle call — anchoring on that pair
    // survives the nested parens that killed a fancier extraction (the
    // control below is what caught it).
    const writerPrefixes = [...writerSource.matchAll(/'([a-z-]+)',\s*\n\s*writer,/g)].map(
        (m) => m[1]
    );

    it('the writer extraction still finds prefixes (control)', () => {
        expect(writerPrefixes.length).toBeGreaterThanOrEqual(2);
    });

    it('every writer prefix has a modal label, and vice versa', () => {
        const modalKeys = Object.keys(BUNDLE_LABELS).sort();
        expect([...new Set(writerPrefixes)].sort()).toEqual(modalKeys);
    });
});

describe('no bundle writer writes around the hash-and-skip seam', () => {
    // CLAUDE.md states as an invariant that a user's own edits are never
    // overwritten, and ADR-013's GeneratedFileWriter is what makes that true: a
    // file whose content no longer matches its recorded hash is skipped and
    // reported. A direct `fsPromises.writeFile` in one of these writers silently
    // returns THAT file to blind-overwrite behaviour, with nothing else failing.
    //
    // Until now the rule was a grep written down in the `ai-context-authoring`
    // skill — a check someone had to remember to run. This is the same check,
    // held by the build instead.
    const WRITERS = ['skillsWriter', 'aiContextWriter', 'mcpConfigWriter'];
    const BUNDLE_DIR = path.join(
        __dirname,
        '../../src/features/project-creation/services/aiBundle'
    );

    // Comments discuss the rule (aiContextWriter's header explains exactly why a
    // direct write would be wrong), so strip them or the doc defeats the test.
    const stripComments = (src: string): string =>
        src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

    it('CONTROL: each writer exists and still has code after comments are stripped', () => {
        for (const w of WRITERS) {
            const src = fs.readFileSync(path.join(BUNDLE_DIR, `${w}.ts`), 'utf-8');
            expect(stripComments(src).trim().length).toBeGreaterThan(200);
        }
    });

    it('CONTROL: the matcher can see a write when one is present', () => {
        expect(/\bwriteFile\b/.test(stripComments('await fsPromises.writeFile(p, s);'))).toBe(true);
    });

    it.each(WRITERS)('%s goes through GeneratedFileWriter, never fs directly', (writer) => {
        const code = stripComments(fs.readFileSync(path.join(BUNDLE_DIR, `${writer}.ts`), 'utf-8'));
        const offenders = code
            .split('\n')
            .map((line, i) => ({ line: line.trim(), no: i + 1 }))
            .filter(({ line }) => /\bwriteFile\b/.test(line));
        expect(offenders).toStrictEqual([]);
    });

    // The three names above are opt-in: a FOURTH file in this directory could write
    // directly and nothing here would look at it. PL-58 (2026-10-03) found exactly
    // that shape in `homeAiContextWriter.ts` — eight direct writes, never checked.
    // It is deliberate, so it gets a row; what changes is that the next one cannot
    // arrive unseen. The whole directory is read, and every file that touches the
    // disk is the seam or carries a written reason here.
    const SEAM = 'generatedFileWriter.ts';
    const DIRECT_WRITE_EXCEPTIONS: Record<string, string> = {
        'homeAiContextWriter.ts':
            'Writes the ONE home Chat context at the projects root (~/.demo-builder/projects): ' +
            '.mcp.json, .claude/, AGENTS.md, CLAUDE.md pointers, skills. Not a per-project ' +
            'bundle, so there is no manifest to record hashes in; its banner says it is ' +
            'rewritten on every activation. Confirmed deliberate 2026-10-03 (PL-58 step 1).',
        'mcpConfigWriter.ts':
            "Appends MCP entries to the project's .gitignore, only the lines not already " +
            'there. Hash-and-skip would fight an append-only file the user owns; every ' +
            "user line is kept, and the append carries the seam's symlink guard. Its " +
            'bundle files still go through the seam (pinned above).',
        'globalMcpEntries.ts':
            "Read-merge-writes ONE key (mcpServers['demo-builder']) in each agent's user " +
            'config (~/.claude.json, ~/.copilot/mcp-config.json), keeping everything else and ' +
            'refusing a file it cannot parse. Outside any project: added at every start-up when ' +
            'missing or stale, removed by the uninstall script (AI-84).',
        'aiDefaultsInstaller.ts':
            "Writes package.json in the project's .demo-builder-mcp/ tools directory: the " +
            'npm manifest for the MCP tool packages. A machine file the installer owns, ' +
            'not one an SC edits.',
    };

    /** Calls that change the disk. Reads (`readFile`, `stat`, `lstat`) are not. */
    const DIRECT_WRITE =
        /\.(writeFile|writeFileSync|appendFile|appendFileSync|copyFile|copyFileSync|cp|rm|rmSync|unlink|unlinkSync|rename|renameSync|createWriteStream)\s*\(|\bwriteFileAtomic\s*\(/;
    const writesDirectly = (src: string): boolean => DIRECT_WRITE.test(stripComments(src));

    const bundleFiles = fs.readdirSync(BUNDLE_DIR).filter((f) => f.endsWith('.ts'));
    const directWriters = bundleFiles.filter((f) =>
        writesDirectly(fs.readFileSync(path.join(BUNDLE_DIR, f), 'utf-8'))
    );

    it('CONTROL: the directory-wide matcher sees writes and deletes, not reads or prose', () => {
        expect(writesDirectly("await fsPromises.appendFile(p, 'x');")).toBe(true);
        expect(writesDirectly('await fsPromises.rm(p, { force: true });')).toBe(true);
        expect(writesDirectly('await fsPromises.readFile(p);')).toBe(false);
        expect(writesDirectly('// a direct `fsPromises.writeFile(` here would clobber')).toBe(false);
        // The real directory: read whole, the seam seen writing, prose not counted.
        expect(bundleFiles.length).toBeGreaterThan(10);
        expect(directWriters).toContain(SEAM);
        expect(directWriters).not.toContain('aiContextWriter.ts');
    });

    it('every file in aiBundle/ that writes to disk is the seam or has a written reason', () => {
        const unexplained = directWriters.filter(
            (f) => f !== SEAM && !(f in DIRECT_WRITE_EXCEPTIONS)
        );
        // Route the write through GeneratedFileWriter, or add a row above saying why
        // this file is not one a user edits.
        expect(unexplained).toStrictEqual([]);
    });

    it('every exception still writes directly — a row for a file that stopped is rot', () => {
        const stale = Object.keys(DIRECT_WRITE_EXCEPTIONS).filter(
            (f) => !directWriters.includes(f)
        );
        expect(stale).toStrictEqual([]);
    });

    it('the number of exceptions only falls', () => {
        // Raising this is a decision a reviewer should see in the diff. Lower it
        // when a row goes away.
        expect(Object.keys(DIRECT_WRITE_EXCEPTIONS)).toHaveLength(4);
    });
});

describe('every user-facing name carries its provenance', () => {
    // On 2026-08-26 four of six user-facing names were wrong, and correcting
    // them took two rounds of research because nothing recorded where any name
    // came from. Provenance is structural now; an empty source is a name
    // someone made up.
    it.each(Object.entries(SERVER_LABELS))('server %s', (_id, entry) => {
        expect(entry.label.length).toBeGreaterThan(0);
        expect(entry.source.length).toBeGreaterThan(10);
    });

    it.each(Object.entries(BUNDLE_LABELS))('bundle %s', (_id, entry) => {
        expect(entry.label.length).toBeGreaterThan(0);
        expect(entry.source.length).toBeGreaterThan(10);
    });
});

describe('every open_view the bundle teaches names a view the tool accepts', () => {
    // The AI-files audit (2026-10) found create-eds-project teaching
    // `open_view view="projects"`; the tool's enum says `projects_list`, so the
    // call failed. The enum is read from the REGISTERED schema, not restated here.
    function acceptedViews(): string[] {
        let views: string[] = [];
        registerViewTools(
            {
                registerTool: (name: string, def: { inputSchema?: Record<string, unknown> }) => {
                    if (name === 'open_view') views = (def.inputSchema?.view as { options: string[] }).options;
                },
            } as unknown as Parameters<typeof registerViewTools>[0],
            async () => undefined,
        );
        return views;
    }

    const sources = [
        ...fs
            .readdirSync(path.join(__dirname, '../../src/features/project-creation/templates/skills'))
            .map((f) => `src/features/project-creation/templates/skills/${f}`),
        'src/features/project-creation/services/aiBundle/agentsMdSections.ts',
        'src/features/project-creation/services/aiBundle/agentsMdStorefrontSections.ts',
        'src/features/project-creation/services/aiBundle/agentsMdAdobeSections.ts',
        'src/features/project-creation/services/aiBundle/homeAiContextWriter.ts',
    ];

    it('CONTROL: the enum was read and the corpus names open_view somewhere', () => {
        expect(acceptedViews()).toContain('projects_list');
        const all = sources.map((f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf-8')).join('\n');
        expect(all).toMatch(/open_view view="/);
    });

    it('names only accepted views', () => {
        const accepted = new Set(acceptedViews());
        const bad: string[] = [];
        for (const file of sources) {
            const text = fs.readFileSync(path.join(__dirname, '../..', file), 'utf-8');
            for (const m of text.matchAll(/open_view view="([^"]+)"/g)) {
                if (!accepted.has(m[1])) bad.push(`${file}: ${m[1]}`);
            }
        }
        expect(bad).toStrictEqual([]);
    });
});
