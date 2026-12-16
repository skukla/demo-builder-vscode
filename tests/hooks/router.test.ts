/**
 * PreToolUse hook router.
 *
 * Five hooks had grown with the same twelve lines of scaffolding copied between
 * them — payload parse, session marker, message on stderr, exit 2. Two of them
 * (`reuse-first-router` and `webview-test-skill-router`) were character-identical
 * apart from a `case` pattern, a marker name and a message. Bash was listed
 * twice, so every Bash call spawned two processes.
 *
 * They are now one dispatcher plus five rule files. These are the first tests any
 * of the hooks have had, and they exist because consolidating means a bug reaches
 * ALL guards at once rather than one.
 *
 * The contract under test:
 *   exit 0 → the tool call proceeds
 *   exit 2 → blocked, and stderr is shown to Claude
 * Anything unexpected must FAIL OPEN. A guard that breaks the session it guards
 * is worse than no guard.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ROUTER = path.join(__dirname, '../../.claude/hooks/router.sh');

interface Result {
    code: number;
    stderr: string;
}

/**
 * An empty process snapshot, used as the DEFAULT for every test.
 *
 * Without it the jest-concurrent rule reads real `ps`, and any test asserting
 * that a jest command is ALLOWED starts depending on whether another jest run
 * happens to be on the machine. That is not hypothetical: it failed 6/6 while
 * two suites ran concurrently, taking the pre-existing jest-pipe test with it.
 * A suite that guards against contention must not itself be contention-sensitive.
 */
const EMPTY_PS = path.join(os.tmpdir(), `dbv-ps-empty-${process.pid}.txt`);
fs.writeFileSync(EMPTY_PS, '    1 /sbin/launchd\n');

/**
 * The router's own TMPDIR, made for this run and removed after it (PL-86).
 *
 * A once-per-session rule drops `${TMPDIR}/.dbv-<rule>-<session>` and stays quiet while it exists,
 * and nothing deletes it. Sharing the real TMPDIR, a session named `router-test-<pid>-<n>` collided
 * with a marker some earlier run with the same reused pid had left, and four "interrupts" cases
 * failed at random: 4,439 such markers had piled up on the owner's machine by 2026-11-01. A private
 * directory means no marker from any other run can be seen.
 */
const ROUTER_TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dbv-router-'));
afterAll(() => fs.rmSync(ROUTER_TMP, { recursive: true, force: true }));

/** Run the router with a payload, capturing exit code and stderr. */
function run(payload: unknown, session = 'test-session', env: NodeJS.ProcessEnv = {}): Result {
    const body =
        typeof payload === 'string'
            ? payload
            : JSON.stringify({ ...(payload as object), session_id: session });
    try {
        execFileSync('bash', [ROUTER], {
            input: body,
            encoding: 'utf-8',
            stdio: 'pipe',
            env: { ...process.env, DBV_JEST_PS: EMPTY_PS, TMPDIR: ROUTER_TMP, ...env },
        });
        return { code: 0, stderr: '' };
    } catch (e) {
        const err = e as { status: number; stderr: string };
        return { code: err.status, stderr: err.stderr ?? '' };
    }
}

/**
 * Write a synthetic `ps -Ao pid=,command=` snapshot for the jest-concurrent rule.
 * PID 1 is used for the fake run so it can never collide with a real ancestor of
 * the hook (the rule skips any jest parent it is nested inside).
 */
function psSnapshot(lines: string[]): string {
    const file = path.join(os.tmpdir(), `dbv-ps-${process.pid}-${n}.txt`);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    return file;
}

const bash = (command: string) => ({ tool_name: 'Bash', tool_input: { command } });
const write = (file_path: string, content?: string) => ({
    tool_name: 'Write',
    tool_input: content === undefined ? { file_path } : { file_path, content },
});
const edit = (file_path: string, new_string?: string) => ({
    tool_name: 'Edit',
    tool_input: new_string === undefined ? { file_path } : { file_path, new_string },
});
const mcp = (tool_name: string) => ({ tool_name, tool_input: {} });

/** Unique session per test so markers never leak between them. */
let n = 0;
const fresh = () => `router-test-${process.pid}-${n++}`;

describe('fails open — the property that matters most', () => {
    it('passes a malformed payload rather than blocking the session', () => {
        expect(run('this is not json').code).toBe(0);
    });

    it('passes an empty payload', () => {
        expect(run('').code).toBe(0);
    });

    it('passes a payload with no recognised fields', () => {
        expect(run({ tool_name: 'Bash', tool_input: {} }).code).toBe(0);
    });

    it('passes ordinary commands untouched', () => {
        for (const c of ['git status', 'ls -la', 'npm run compile', 'echo hi']) {
            expect(run(bash(c)).code).toBe(0);
        }
    });
});

describe('jest-pipe rule — blocks EVERY time, no session marker', () => {
    it('blocks jest piped to tail', () => {
        const r = run(bash('npx jest --no-coverage | tail -20'), fresh());
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/never pipe jest/i);
    });

    it('blocks jest piped to head and to grep', () => {
        expect(run(bash('npx jest | head -5'), fresh()).code).toBe(2);
        expect(run(bash('npx jest foo | grep FAIL'), fresh()).code).toBe(2);
    });

    it('blocks AGAIN in the same session — this one is not once-per-session', () => {
        // Deliberate difference from the routing nudges: a hard stop on a
        // mechanical mistake must not be spendable by making it twice.
        const s = fresh();
        expect(run(bash('npx jest | tail -5'), s).code).toBe(2);
        expect(run(bash('npx jest | tail -5'), s).code).toBe(2);
    });

    it('allows the redirect form it recommends', () => {
        expect(run(bash('npx jest --no-coverage > /tmp/out.txt 2>&1'), fresh()).code).toBe(0);
    });
});

describe('jest-concurrent rule — blocks a run while another is in flight', () => {
    // Measured 2026-08-13: two overlapping full suites failed 4-6 suites on every
    // one of 6 trials; a solo run failed none in 10. The rule exists so a gate
    // result is never quietly collected from a contended box.
    const OTHER_RUN = '    1 node /repo/node_modules/.bin/jest --no-coverage';

    it('blocks npx jest when another run is live', () => {
        const r = run(bash('npx jest --no-coverage > /tmp/out.txt 2>&1'), fresh(), {
            DBV_JEST_PS: psSnapshot([OTHER_RUN]),
        });
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/already in flight/i);
    });

    it('blocks the npm wrappers too — they start jest without naming it', () => {
        const ps = psSnapshot([OTHER_RUN]);
        expect(run(bash('npm test'), fresh(), { DBV_JEST_PS: ps }).code).toBe(2);
        expect(run(bash('npm run test:fast'), fresh(), { DBV_JEST_PS: ps }).code).toBe(2);
    });

    it('blocks AGAIN in the same session — a second run is wrong, not merely noisy', () => {
        const s = fresh();
        const ps = psSnapshot([OTHER_RUN]);
        expect(run(bash('npx jest'), s, { DBV_JEST_PS: ps }).code).toBe(2);
        expect(run(bash('npx jest'), s, { DBV_JEST_PS: ps }).code).toBe(2);
    });

    it('allows a run when nothing else is going', () => {
        const ps = psSnapshot(['    1 /sbin/launchd', '  222 node esbuild.config.js --watch']);
        expect(
            run(bash('npx jest --no-coverage > /tmp/out.txt 2>&1'), fresh(), {
                DBV_JEST_PS: ps,
            }).code
        ).toBe(0);
    });

    it('ignores a watch-mode parent — it is idle almost always', () => {
        const ps = psSnapshot(['    1 node /repo/node_modules/.bin/jest --watch']);
        expect(run(bash('npx jest'), fresh(), { DBV_JEST_PS: ps }).code).toBe(0);
    });

    it('does not count a jest run that is its own ancestor', () => {
        // process.ppid is a real ancestor of the bash the router spawns, so a
        // snapshot naming it as a jest parent must NOT count. Without this the
        // rule blocks every guarded command for the lifetime of any jest run,
        // including the one running these tests.
        const ps = psSnapshot([`${process.ppid} node /repo/node_modules/.bin/jest --no-coverage`]);
        expect(run(bash('npx jest'), fresh(), { DBV_JEST_PS: ps }).code).toBe(0);
    });

    it('still blocks when an ancestor run AND a foreign run are both live', () => {
        const ps = psSnapshot([
            `${process.ppid} node /repo/node_modules/.bin/jest --no-coverage`,
            OTHER_RUN,
        ]);
        expect(run(bash('npx jest'), fresh(), { DBV_JEST_PS: ps }).code).toBe(2);
    });

    it('ignores commands that merely mention jest without running it', () => {
        const ps = psSnapshot([OTHER_RUN]);
        const inspections = [
            'cat /tmp/jest-output.txt',
            'ls node_modules/.bin/jest',
            // The regression that sent a peer session into a false block: an
            // inspection pipeline naming jest as a grep argument, which is close
            // to what this rule's own message tells you to run.
            'ps -Ao pid=,lstart=,command= | grep jest',
            'grep -rn jest jest.config.js',
        ];
        for (const c of inspections) {
            expect(run(bash(c), fresh(), { DBV_JEST_PS: ps }).code).toBe(0);
        }
    });

    it('still fires on invocation forms that are easy to miss', () => {
        const ps = psSnapshot([OTHER_RUN]);
        const invocations = [
            'TMPDIR=/tmp/x npx jest --no-coverage',
            'node --max-old-space-size=4096 node_modules/.bin/jest',
            'cd /repo && npx jest tests/foo',
        ];
        for (const c of invocations) {
            expect(run(bash(c), fresh(), { DBV_JEST_PS: ps }).code).toBe(2);
        }
    });
});

describe('reuse-first rule — new UI components only', () => {
    it('interrupts creating a component that does not exist yet', () => {
        const r = run(write('/repo/src/features/x/ui/BrandNewThing.tsx'), fresh());
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/reuse-first/);
    });

    it('stays out of the way for a file that already exists', () => {
        // Editing an existing component is not the reflex being guarded.
        expect(run(write(ROUTER), fresh()).code).toBe(0);
    });

    it('ignores test files', () => {
        expect(run(write('/repo/tests/features/x/ui/Thing.tsx'), fresh()).code).toBe(0);
    });
});

describe('webview-test rule', () => {
    it('interrupts a new Spectrum webview test', () => {
        const r = run(edit('/repo/tests/features/x/ui/Thing.test.tsx'), fresh());
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/webview-test-authoring/);
    });

    it('ignores a node-side handler test', () => {
        expect(run(edit('/repo/tests/features/x/handlers/thing.test.ts'), fresh()).code).toBe(0);
    });
});

describe('adobe-docs rule — matches on TOOL NAME, not on any payload field', () => {
    it('interrupts a docs search', () => {
        const r = run(mcp('mcp__adobe-exl__search_experience_league'), fresh());
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/adobe-docs-lookup/);
    });

    it('interrupts WebSearch and WebFetch', () => {
        expect(run(mcp('WebSearch'), fresh()).code).toBe(2);
        expect(run(mcp('WebFetch'), fresh()).code).toBe(2);
    });

    it('ignores an unrelated MCP tool', () => {
        expect(run(mcp('mcp__serena__find_symbol'), fresh()).code).toBe(0);
    });
});

describe('rules do not bleed into each other', () => {
    // Each rule must fire ONLY for its own trigger. With five rules in one
    // dispatcher, a loose pattern silently steals another rule's calls.
    it('a Bash rule never fires on a file-path payload, and vice versa', () => {
        expect(run(write('/repo/src/features/x/ui/New.tsx'), fresh()).stderr).not.toMatch(
            /never pipe jest/
        );
        expect(run(bash('npx jest --no-coverage | tail -5'), fresh()).stderr).not.toMatch(
            /reuse-first|webview-test-authoring/
        );
    });
});

describe('secret-files rule — public repo defense-in-depth', () => {
    // The repo is PUBLIC and GitGuardian only scans PR diffs (non-required on
    // develop). This rule is the local layer: no .env files in the repo tree,
    // no high-confidence secret material in Write/Edit content bound for it.
    const REPO = path.resolve(__dirname, '../..');
    const inRepo = { CLAUDE_PROJECT_DIR: REPO };

    it('blocks writing a .env file inside the project', () => {
        const r = run(write(path.join(REPO, '.env')), fresh(), inRepo);
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/public/i);
    });

    it('blocks editing .env.local inside the project', () => {
        const r = run(edit(path.join(REPO, 'some/dir/.env.local'), 'X=1'), fresh(), inRepo);
        expect(r.code).toBe(2);
    });

    it('allows .env writes OUTSIDE the project (extension test dirs are legitimate)', () => {
        const r = run(write('/Users/dev/.demo-builder/projects/demo/.env'), fresh(), inRepo);
        expect(r.code).toBe(0);
    });

    it('is a hard stop, not once-per-session', () => {
        const session = fresh();
        expect(run(write(path.join(REPO, '.env')), session, inRepo).code).toBe(2);
        expect(run(write(path.join(REPO, '.env')), session, inRepo).code).toBe(2);
    });

    it('blocks a GitHub token pattern in content bound for the repo', () => {
        const token = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
        const r = run(write(path.join(REPO, 'src/x.ts'), `const t = '${token}';`), fresh(), inRepo);
        expect(r.code).toBe(2);
        expect(r.stderr).toMatch(/secret/i);
    });

    it('blocks a private-key block in content bound for the repo', () => {
        const r = run(
            edit(path.join(REPO, 'docs/notes.md'), '-----BEGIN RSA PRIVATE KEY-----\nMIIE...'),
            fresh(),
            inRepo
        );
        expect(r.code).toBe(2);
    });

    it('blocks a credentialed mongodb URI in content bound for the repo', () => {
        const r = run(
            write(
                path.join(REPO, 'scripts/probe.mjs'),
                "const uri = 'mongodb+srv://svc-user:hunter2pass@cluster0.example.net/db';"
            ),
            fresh(),
            inRepo
        );
        expect(r.code).toBe(2);
    });

    it('allows the fake-test-password convention', () => {
        // An EDIT, not a Write. `32-test-authoring` claims a Write to a test file
        // that does not exist yet, so a Write here would exit 2 for a reason that
        // has nothing to do with secrets — and this case is about rule 20 alone.
        const r = run(
            edit(path.join(REPO, 'tests/x.test.ts'), "const pw = 'fake-test-pw-not-a-secret';"),
            fresh(),
            inRepo
        );
        expect(r.code).toBe(0);
    });

    it('allows secret-looking content OUTSIDE the project (scratchpad captures)', () => {
        const token = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
        const r = run(write('/tmp/scratch/capture.json', `{"t":"${token}"}`), fresh(), inRepo);
        expect(r.code).toBe(0);
    });

    it('fails open when CLAUDE_PROJECT_DIR is unset', () => {
        const r = run(write('/somewhere/.env'), fresh(), { CLAUDE_PROJECT_DIR: '' });
        expect(r.code).toBe(0);
    });
});

/**
 * EVERY rule is reachable — the pre-filter admits at least one payload it blocks.
 *
 * WHY THIS EXISTS, from the same mistake made twice. The router opens with a
 * cheap substring gate: if the payload contains none of a listed set of tokens it
 * exits before any rule is sourced. That gate is hand-maintained, and a rule whose
 * token is missing NEVER RUNS — while looking exactly like a rule that simply
 * never matched. Nothing distinguishes the two from the outside.
 *
 * It happened to `12-unquoted-glob` (gating on `--exclude=` silently dropped every
 * `--exclude-dir=` call) and again on 2026-08-30 to `13-piped-exit-code`, which was
 * written, reviewed, and proved dead by its own harness before anyone noticed the
 * gate. The first was caught by a test written for that one rule; this generalises
 * it so the third time fails immediately. (Both rules have since moved to the
 * dev-pipeline plugin's shell guard, abfadd4e7; their files are gone here.)
 *
 * The table is checked against the directory in BOTH directions, so a new rule
 * cannot skip it and a deleted one cannot leave a row behind.
 */
describe('every rule is reachable through the pre-filter', () => {
    const RULES_DIR = path.join(__dirname, '../../.claude/hooks/rules');
    const REPO2 = path.resolve(__dirname, '../..');
    const LIVE_JEST = '    1 node /repo/node_modules/.bin/jest --no-coverage';
    const PIPE_TAIL = '| tail -5';
    const BAD_ORDER = '2>&1 > out.txt';

    /** One payload per rule that the rule MUST block. */
    const PROBES: Record<string, () => Result> = {
        'jest-pipe': () => run(bash(`npx jest --no-coverage ${PIPE_TAIL}`), fresh()),
        'jest-redirect': () => run(bash(`npx jest --no-coverage ${BAD_ORDER}`), fresh()),
        'jest-concurrent': () =>
            run(bash('npx jest --no-coverage > out.txt 2>&1'), fresh(), {
                DBV_JEST_PS: psSnapshot([LIVE_JEST]),
            }),
        'secret-files': () =>
            run(write(path.join(REPO2, '.env'), 'X=1'), fresh(), { CLAUDE_PROJECT_DIR: REPO2 }),
        'reuse-first': () => run(write(path.join(REPO2, 'src/features/x/ui/BrandNew.tsx')), fresh()),
        // A .ts path, deliberately: the pre-filter's `*.tsx*` token does not admit
        // `.ts`, so this probe is the thing standing between the rule and a fourth
        // instance of a guard that is unreachable at the gate.
        'registry-dir': () =>
            run(write(path.join(REPO2, 'tests/sop/brand-new-enforcer.test.ts')), fresh()),
        'webview-test-skill': () =>
            run(edit(path.join(REPO2, 'tests/features/x/ui/Thing.test.tsx')), fresh()),
        'adobe-docs': () => run(mcp('mcp__adobe-exl__search_experience_league'), fresh()),
        // The six added 2026-09-10. Each needed a NEW pre-filter token, and until
        // those landed every one of these payloads exited at the gate — which is
        // precisely why a `.test.ts` write reached no rule while the splitting
        // playbook went unread.
        'test-authoring': () =>
            run(write(path.join(REPO2, 'tests/features/x/brand-new-suite.test.ts')), fresh()),
        'new-instrument': () =>
            run(write(path.join(REPO2, 'scripts/brandNewInstrument.mjs')), fresh()),
        'css-baseline': () =>
            run(edit(path.join(REPO2, 'src/core/ui/styles/index.css')), fresh()),
        'wizard-step': () =>
            run(edit(path.join(REPO2, 'src/features/project-creation/config/wizard-steps.json')), fresh()),
        'ai-bundle': () =>
            run(edit(path.join(REPO2, 'src/features/project-creation/services/aiBundle/aiToolingGate.ts')), fresh()),
        'mcp-tool': () =>
            run(edit(path.join(REPO2, 'src/features/ai/server/toolDescriptors.ts')), fresh()),
        // The seven added later on 2026-09-10. Two of them — `handlers.ts` and
        // `core/shell/orgContextEnv.ts` — were gated out by the pre-filter on the
        // first run and found by their own proofs, which is the fourth and fifth
        // time that gate has been the actual bug. A third of the seven, `push-no-verify`, was
        // deleted 2026-12-16: the dev-pipeline shell guard refuses the same pushes.
        // `npm run ledger` carries neither `.mjs` nor `scripts/`: it needs its own gate token.
        'toolbox-scripts': () => run(bash('npm run ledger -- check mutation'), fresh()),
        'webview-handler': () => run(edit(path.join(REPO2, 'src/types/messages.ts')), fresh()),
        'appbuilder-component': () =>
            run(edit(path.join(REPO2, 'src/features/components/config/app-builder-components.json')), fresh()),
        'eds-publish': () =>
            run(edit(path.join(REPO2, 'src/features/eds/services/helix/helixApiClient.ts')), fresh()),
        'eds-dropin': () =>
            run(edit(path.join(REPO2, 'src/features/eds/services/placeholderStubs.ts')), fresh()),
        'org-context': () =>
            run(edit(path.join(REPO2, 'src/features/authentication/services/ensureOrgContext.ts')), fresh()),
        'god-file': () =>
            run(edit(path.join(REPO2, 'src/features/eds/services/edsPipeline.ts')), fresh()),
    };

    /** `rule_id=` as declared inside each rule file — the name the table keys on. */
    function idsOnDisk(): string[] {
        return fs
            .readdirSync(RULES_DIR)
            .filter((f) => f.endsWith('.rule'))
            .map((f) => {
                const m = fs.readFileSync(path.join(RULES_DIR, f), 'utf-8').match(/^rule_id=(\S+)/m);
                if (!m) throw new Error(`${f} declares no rule_id`);
                return m[1];
            })
            .sort();
    }

    it('CONTROL: rules are found on disk and each declares an id', () => {
        // A zero here would make every assertion below pass over an empty list —
        // which is the same failure shape this whole describe exists to catch.
        expect(idsOnDisk().length).toBeGreaterThan(5);
    });

    it('the probe table and the rules directory agree, in both directions', () => {
        expect({
            rulesWithNoProbe: idsOnDisk().filter((id) => !(id in PROBES)),
            probesForNoRule: Object.keys(PROBES).filter((id) => !idsOnDisk().includes(id)),
        }).toEqual({ rulesWithNoProbe: [], probesForNoRule: [] });
    });

    it.each(Object.keys(PROBES))('%s reaches its rule and blocks', (id) => {
        const r = PROBES[id]();
        // code 0 here means the pre-filter swallowed it — the rule never ran.
        expect({ id, code: r.code }).toEqual({ id, code: 2 });
        expect(r.stderr.trim().length).toBeGreaterThan(0);
    });
});

describe('a declared pipeline tool is run through the toolbox (R-277, R-287)', () => {
    it('refuses a hand-typed run of plainWords.mjs and names the tool and its subcommands', () => {
        const r = run(bash('node scripts/plainWords.mjs gaps --area eds'), fresh());
        expect({
            code: r.code,
            namesTool: r.stderr.includes('run_tool with ["plain_words"'),
            namesGapRule: r.stderr.includes('the tool is missing a subcommand'),
        }).toEqual({ code: 2, namesTool: true, namesGapRule: true });
    });

    it('refuses npm run ledger and names the ledger tool', () => {
        const r = run(bash('npm run ledger -- list progress'), fresh());
        expect({ code: r.code, namesTool: r.stderr.includes('declared pipeline tool `ledger`') }).toEqual({
            code: 2,
            namesTool: true,
        });
    });

    // R-287. `scan.sh` carries neither `.mjs` nor `scripts/`, so this one is also the proof
    // that the router's pre-filter lets the dead-code scan through to the rule.
    it('refuses a hand-typed dead-code scan and names the dead_code_scan tool', () => {
        const r = run(bash('bash .claude/skills/dead-code-scan/scan.sh src'), fresh());
        expect({
            code: r.code,
            namesTool: r.stderr.includes('declared pipeline tool `dead_code_scan`'),
            namesCall: r.stderr.includes('run_tool with ["dead_code_scan"'),
        }).toEqual({ code: 2, namesTool: true, namesCall: true });
    });

    it('refuses a hand-typed live MCP probe and names the mcp_probe tool', () => {
        const r = run(bash('node .claude/skills/mcp-live-probe/probe.mjs wait'), fresh());
        expect({
            code: r.code,
            namesTool: r.stderr.includes('declared pipeline tool `mcp_probe`'),
            namesCall: r.stderr.includes('run_tool with ["mcp_probe"'),
        }).toEqual({ code: 2, namesTool: true, namesCall: true });
    });

    it('refuses the probe through a variable, the form sessions typed most', () => {
        const r = run(bash('P=.claude/skills/mcp-live-probe/probe.mjs; node $P info'), fresh());
        expect({ code: r.code, namesTool: r.stderr.includes('`mcp_probe`') }).toEqual({
            code: 2,
            namesTool: true,
        });
    });

    it('CONTROL: reading the script, or quoting its name, still passes', () => {
        expect(run(bash('cat .claude/skills/dead-code-scan/scan.sh'), fresh()).code).toBe(0);
        expect(run(bash('cat scripts/plainWords.mjs'), fresh()).code).toBe(0);
        expect(run(bash('grep -n "npm run ledger" CLAUDE.md'), fresh()).code).toBe(0);
    });
});

/**
 * PL-86's control: a marker left by ANOTHER run, in the real TMPDIR, under the session this suite
 * is about to use, must not silence the rule. Before the private TMPDIR it did.
 */
describe('a marker another run left behind', () => {
    it('does not silence a once-per-session rule', () => {
        const session = fresh();
        const stale = path.join(os.tmpdir(), `.dbv-reuse-first-${session}`);
        fs.writeFileSync(stale, '');
        try {
            const r = run(write('/repo/src/features/x/ui/AnotherNewThing.tsx'), session);
            expect(r.code).toBe(2);
        } finally {
            fs.rmSync(stale, { force: true });
        }
    });
});
