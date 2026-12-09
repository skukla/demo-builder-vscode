/**
 * Raw text never reaches a screen (PL-124 step 6, 2026-12-03). The compiler does most of it: every
 * failure field a screen draws is typed `PlainText`, and only `src/core/utils/plainText.ts` makes one.
 * This suite bans the ways round the type, each with a control that plants the break:
 *
 * - the function that let untyped text through while the code was being typed (`notYetPlain`, PL-102)
 *   does not come back, under that name;
 * - `plainName`, which marks any string, is never handed a failure's own words;
 * - a screen never takes a thrown error's own words (`error.message`, `String(error)`);
 * - a failure field a screen keeps, or is sent, is never typed `string`;
 * - a sentence of ours never carries a server's or a library's words (a status code, an API route, a
 *   field or tool name, a Node code, a stack, a validator's message), anywhere in `src/`;
 * - and the translators, handed real raw failures, answer with none of them.
 *
 * It replaced `user-facing-errors.test.ts`, a scan for `error: error.message` and its list of exceptions:
 * each exception was read, and what is left answers a log, the diagnostics report or an agent.
 *
 * A datapack removal's outcome (`DatapackRemoval`) is what Reset, Delete, Edit, Configure and Clear
 * draw their row, stop or result from. Every word in it is plain: what it kept (`scLines`), why it
 * stopped (`kept`) and the pack it saved into (`savedInto`); the raw note and reason go to the Debug
 * Logs where the removal is read (DI-24 follow-up, 2026-11-30: Reset and Delete had shown Commerce's
 * own refusal words). Its raw text fields are listed below (none), and `npm run typecheck:tests`
 * fails when one is added.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ALL_FILES, ROOT } from './architectureScan';
import {
    namesMadeOfErrorsIn,
    parse,
    thrownWordsIn,
    untypedFailureFieldsIn,
    type BanFinding,
} from './plainTextBan.scan';
import { plainSentencesIn, ruleBreaks } from '../../scripts/lib/plainSentences';
import { knownPlain, plainFailure, type PlainText } from '@/core/utils/plainText';
import { explainAdobeAccessFailure } from '@/features/authentication/services/authenticationErrorFormatter';
import { plainFailure as plainDatapackFailure } from '@/features/data-installer/plainFailure';
import { knownGitHubPlain, knownHelixPlain } from '@/features/eds/services/errorFormatters';
import type { DatapackRemoval } from '@/features/eds/services/reset/resetDatapackStep';
import { knownApiAccessFailure, knownMeshFailure, meshDeploymentFailure } from '@/features/mesh/utils/errorFormatter';

const MAKER = 'src/core/utils/plainText.ts';
const isScreen = (file: string): boolean => file.includes('/ui/');
const SCREENS = ALL_FILES.filter(isScreen);
/** What a screen is sent: the shared types are where those fields are declared. */
const SHARED_TYPES = ALL_FILES.filter((file) => file.startsWith('src/types/'));

const sourceOf = (file: string): string => readFileSync(join(ROOT, file), 'utf8');
const at = (found: readonly BanFinding[]): string[] => found.map((f) => `${f.file}:${f.line}  ${f.code}`);
const scanAll = (files: readonly string[], scan: (source: ReturnType<typeof parse>) => BanFinding[]): string[] =>
    files.flatMap((file) => at(scan(parse(file, sourceOf(file)))));

/** Why an AI check's list could not be read: `aiStatusDerivations.ts` reads only that the field is there. */
const INSPECTOR = 'The log gets the words; a screen reads only whether the field is there.';

/**
 * A failure field that holds someone else's words on purpose, by file and name, with why no screen
 * draws it. Shrink only.
 */
const RAW_ON_PURPOSE: Readonly<Record<string, string>> = {
    'src/types/erpIntegration.ts error': "The integration app's own answers, for handlers, the log and agents; a screen gets the handler's sentence.",
    'src/types/ai.ts skillsError': INSPECTOR,
    'src/types/ai.ts mcpsError': INSPECTOR,
    'src/types/ai.ts sessionMcpsError': INSPECTOR,
    'src/features/dashboard/ui/hooks/dashboardStatusTypes.ts skillsError': INSPECTOR,
    'src/features/dashboard/ui/hooks/dashboardStatusTypes.ts mcpsError': INSPECTOR,
};

/** Real raw failures, one for each kind the app has shown: none of their words may reach a screen. */
const RAW_FAILURES = [
    'Request failed with status code 418',
    'Commerce answered 404 for V1/products/abc: {"message":"The product that was requested doesn\'t exist."}',
    'GET https://api.github.com/repos/o/r - 404: Not Found',
    'HTTP 502 Bad Gateway',
    '{"reasonCode":"TEMPLATE_NOT_FOUND"}',
    "ENOENT: no such file or directory, open '/Users/someone/.demo-builder/x.json'",
    'connect ECONNREFUSED 127.0.0.1:9000',
    "TypeError: Cannot read properties of undefined (reading 'id')\n    at load (/app/dist/extension.js:1:2)",
    'npm ERR! code ERESOLVE',
    'Expected string, received number at "name"',
    '› Error: CONSOLE_API_ERROR: 400 - Bad Request',
    'fatal: unable to access the remote: Could not resolve host: github.com',
    'Bad credentials',
    '503 Service Unavailable',
    '504 Gateway Timeout from CoreConsoleAPISDK: licenses',
];

/** Every function that turns raw text into words for a person. Each answers a sentence or nothing. */
const TRANSLATORS: Readonly<Record<string, (raw: string) => PlainText | undefined>> = {
    knownPlain: (raw) => knownPlain(raw),
    plainFailure: (raw) => plainFailure(new Error(raw)),
    'the data installer\'s plainFailure': (raw) => plainDatapackFailure(new Error(raw), { kind: 'products' }),
    knownGitHubPlain: (raw) => knownGitHubPlain(new Error(raw)),
    knownHelixPlain: (raw) => knownHelixPlain(new Error(raw)),
    explainAdobeAccessFailure: (raw) => explainAdobeAccessFailure(raw),
    knownApiAccessFailure: (raw) => knownApiAccessFailure(raw),
    knownMeshFailure: (raw) => knownMeshFailure(raw),
    meshDeploymentFailure: (raw) => meshDeploymentFailure(new Error(raw)).plain,
};

/** The enforced rules a sentence breaks (Title Case is a guess, and only reported). */
const broken = (text: string): string[] => ruleBreaks(text).filter((b) => b.enforced).map((b) => b.rule);

/** `any` could be anything, raw text included. */
type IsAny<V> = 0 extends 1 & V ? true : false;

/**
 * Whether a value can hold text that is not {@link PlainText}: a string, a list of them, or an object
 * with such a field at any depth, or `any`. Spread over a union, so `string | number` counts: one
 * member that can be raw is enough (`true extends …` in `RawTextKeys`). Plain words, lists of them,
 * objects holding only those, and flags do not.
 */
type HoldsRawText<V> =
    IsAny<V> extends true
        ? true
        : V extends PlainText
          ? false
          : V extends string
            ? true
            : V extends ReadonlyArray<infer E>
              ? HoldsRawText<E>
              : V extends object
                ? [RawTextKeys<V>] extends [never]
                    ? false
                    : true
                : false;

/** The keys of `T` whose value can hold raw text (`HoldsRawText`). */
type RawTextKeys<T> = {
    [K in keyof T]-?: true extends HoldsRawText<NonNullable<T[K]>> ? K : never;
}[keyof T];

/**
 * Every raw text field of a removal's outcome, and why it may be raw: none. A new one is a compile
 * error here (missing key); type it `PlainText` instead (`plainFailure` for why something stopped,
 * `plainName` for a name), or log it where the removal is read. `kept` and `savedInto` left this list
 * on 2026-11-30 (owner).
 */
const REMOVAL_RAW_TEXT: Record<RawTextKeys<DatapackRemoval>, string> = {};

describe('the pass-through stays deleted', () => {
    /** The name of the function that let untyped text through, in code or a comment. */
    const PASS_THROUGH = /\bnotYetPlain\b/;

    it('nothing in src/ names it', () => {
        expect(ALL_FILES.filter((file) => PASS_THROUGH.test(sourceOf(file)))).toStrictEqual([]);
    });

    it('CONTROL: the scan reads the file that defined it, and sees the name where it is planted', () => {
        expect(ALL_FILES).toContain(MAKER);
        expect(sourceOf(MAKER)).toContain('export function plainFailure(');
        expect(PASS_THROUGH.test('const a = lines.map(notYetPlain);')).toBe(true);
    });
});

describe("plainName is for a name, an id or a path, never a failure's words", () => {
    it('no call in src/ is handed error text', () => {
        expect(scanAll(ALL_FILES, namesMadeOfErrorsIn)).toStrictEqual([]);
    });

    it('CONTROL: catches each shape, and passes names', () => {
        const planted = parse(
            'planted.ts',
            [
                'try { f(); } catch (thrown) { g(plainName((thrown as Error).message)); }',
                'plainName(String(err));',
                'plainName(`it said ${result.stderr.trim()}`);',
                "plainName(answer.agentDetail ?? '');",
                'plainName(rawWords(error) ?? x);',
                'plainName(toError(thrown).message);',
                'plainName(extractErrorMessage(thrown));',
                'list(errors.map((e) => e.message).map(plainName));',
                // Names, and our own config's words.
                'plainName(project.name);',
                'plainName(String(stepId));',
                'plainName(step.message.trim());',
                'list(projects.map((p) => p.name).map(plainName));',
            ].join('\n')
        );
        expect(namesMadeOfErrorsIn(planted).map((f) => f.line)).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });
});

describe("a screen never takes a thrown error's own words", () => {
    it('no screen does', () => {
        expect(scanAll(SCREENS, thrownWordsIn)).toStrictEqual([]);
    });

    it('CONTROL: reads the real screens, and catches each shape but a log or an error made again', () => {
        expect(SCREENS.length).toBeGreaterThan(200);
        const planted = parse(
            'planted.tsx',
            [
                'try { f(); } catch (thrown) { setError((thrown as Error).message); }',
                'request().catch((failure: Error) => setError(failure.message));',
                'setError(error instanceof Error ? error.message : x);',
                'setError(String(err));',
                'const line = `It failed: ${error}`;',
                'const b = <p>{read.error.message}</p>;',
                // Where raw words belong, and a message that is ours.
                "try { f(); } catch (thrown) { log.error('It failed', (thrown as Error).message); }",
                "webviewClient.log('error', `It stopped: ${error.message}`);",
                'throw new Error(String(err));',
                'const c = <p>{failure.message}</p>;',
                'setError(plainFailure(error));',
            ].join('\n')
        );
        expect(thrownWordsIn(planted).map((f) => f.line)).toStrictEqual([1, 2, 3, 4, 5, 6]);
    });
});

describe('a failure field a screen keeps or is sent is typed as our words', () => {
    const found = [...SCREENS, ...SHARED_TYPES].flatMap((file) => untypedFailureFieldsIn(parse(file, sourceOf(file))));
    const keyOf = (f: BanFinding): string => `${f.file} ${f.code.split(/[?:]/)[0]}`;

    it('none is a plain string', () => {
        expect(at(found.filter((f) => !(keyOf(f) in RAW_ON_PURPOSE)))).toStrictEqual([]);
    });

    it('every exception is still there', () => {
        const keys = new Set(found.map(keyOf));
        expect(Object.keys(RAW_ON_PURPOSE).filter((key) => !keys.has(key))).toStrictEqual([]);
    });

    it('CONTROL: catches a field, a prop, a parameter and a state, and passes typed ones', () => {
        const planted = parse(
            'planted.tsx',
            [
                'interface A { error?: string }',
                'interface B { loadError: string | null }',
                'function C({ x }: { problem?: string }) { return x; }',
                'const d = (failure: string | undefined) => failure;',
                'const [error, setError] = useState<string | undefined>(undefined);',
                // Typed, a code, or not a failure.
                'interface E { error?: PlainText }',
                "interface F { error?: 'network' | 'timeout' }",
                'const [problem, setProblem] = useState<PlainText | null>(null);',
                'interface G { onError: (text: string) => string }',
                'interface H { name: string }',
            ].join('\n')
        );
        expect(untypedFailureFieldsIn(planted).map((f) => f.line)).toStrictEqual([1, 2, 3, 4, 5]);
    });
});

describe("a sentence of ours carries no server's or library's words", () => {
    it('none in src/ breaks a wording rule', () => {
        const found = ALL_FILES.flatMap((file) =>
            plainSentencesIn(file, sourceOf(file)).flatMap((s) =>
                s.breaks.filter((b) => b.enforced).map((b) => `${s.file}:${s.line}  ${b.rule}  "${s.text}"`)
            )
        );
        expect(found).toStrictEqual([]);
    });

    it.each(Object.entries(TRANSLATORS))('%s answers real raw failures in words of ours, or not at all', (_name, translate) => {
        const said = RAW_FAILURES.flatMap((raw) => translate(raw) ?? []);

        expect(said.flatMap((text) => broken(text).map((rule) => `${rule}: ${text}`))).toStrictEqual([]);
        expect(RAW_FAILURES.filter((raw) => said.some((text) => text.includes(raw)))).toStrictEqual([]);
    });

    it('CONTROL: the rules catch raw failures, and every translator answers one of them', () => {
        // npm's and git's words break no rule: the second half of the check above holds those.
        expect(RAW_FAILURES.filter((raw) => broken(raw).length > 0).length).toBeGreaterThan(6);
        const silent = Object.entries(TRANSLATORS).filter(([, translate]) => !RAW_FAILURES.some((raw) => translate(raw)));
        expect(silent.map(([name]) => name)).toStrictEqual([]);
    });
});

describe("a datapack removal's outcome reaches a screen only as plain lines", () => {
    it('carries no raw text field at all', () => {
        expect(Object.keys(REMOVAL_RAW_TEXT)).toStrictEqual([]);
    });

    it('CONTROL: finds raw text alone, in a list or nested, and passes plain words in each shape', () => {
        type Shape = {
            raw?: string;
            notes?: string[];
            nested?: { why: string };
            orCount?: string | number;
            orList?: string | string[];
            orObject?: string | { text: string };
            anything?: any;
            line?: PlainText;
            lines?: readonly PlainText[];
            plainNested?: { why: PlainText; count: number };
            flag?: true;
        };
        const found: Array<RawTextKeys<Shape>> = [
            'raw',
            'notes',
            'nested',
            'orCount',
            'orList',
            'orObject',
            'anything',
        ];
        // @ts-expect-error a PlainText field is not raw text
        const plainField: RawTextKeys<Shape> = 'line';
        // @ts-expect-error nor are plain lines
        const plainLines: RawTextKeys<Shape> = 'lines';
        // @ts-expect-error nor an object holding only plain words
        const plainNested: RawTextKeys<Shape> = 'plainNested';
        // @ts-expect-error nor a flag
        const flag: RawTextKeys<Shape> = 'flag';
        expect([...found, plainField, plainLines, plainNested, flag]).toHaveLength(11);
    });
});
