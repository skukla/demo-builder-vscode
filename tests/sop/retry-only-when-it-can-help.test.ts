/**
 * SOP: a screen offers Retry only while a retry can help (PL-106).
 *
 * The rule: a failure's main button is Retry while trying again can get past it, and Fix with AI
 * once it cannot, or after two retries that did not help. The extension says which (`retryable`,
 * read off the raw words by `retryOf` before they are made plain), and the screen builds the button
 * through `failedButtonLabel` (`@/core/utils/fixWithAi`) or `retryOrFix`
 * (`@/core/ui/components/feedback/retryOrFix`), which posts `fixOperationWithAi`.
 *
 * Before this, screens wrote `label: 'Retry'` by hand, and an SC could press Retry on a
 * refused sign-in or a broken request for as long as they liked, getting the same failure each time.
 *
 * WHAT IT READS. Every `.ts`/`.tsx` under a `ui/` directory in `src/`: string literals, template
 * heads and JSX text, found by the TypeScript parser. A piece that starts with the word "Retry" is
 * a Retry written by hand ("Retrying" is a status line, not a button, and does not count).
 *
 * WHAT IT ALLOWS: the ledger below, each with why the button is not a failure's way on.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import { workingTreeFiles } from './architectureScan';

const ROOT = join(__dirname, '..', '..');

/** A piece of text that starts with the word Retry. */
const RETRY_WORD = /^\s*Retry\b/;

/** Files allowed a hand-written Retry, how many, and why. Shrink it; never grow it without a reason. */
const LEDGER: Record<string, { count: number; reason: string }> = {
    'src/core/ui/components/integrations/IntegrationActionsMenu.tsx': {
        count: 1,
        reason:
            "A failed card's menu label. The card model offers it only while the recorded failure " +
            'leaves a retry able to help, and Fix with AI once it says not (`statusVerb`, PL-139).',
    },
    'src/features/authentication/ui/steps/AdobeAuthStep.tsx': {
        count: 1,
        reason:
            '"Retry Login" opens the Adobe sign-in again after the browser sign-in timed out: the button ' +
            "is the fix itself. The sign-in check's own failure goes through `retryOrFix`.",
    },
    'src/features/eds/ui/components/ServiceCardShell.tsx': {
        count: 1,
        reason:
            "The GitHub and DA.live cards' Retry starts their sign-in again (`onConnect`, `onSetup`): " +
            'the button is the fix itself, as "Retry Login" is.',
    },
    'src/features/data-installer/ui/components/job/ResultPhase.tsx': {
        count: 1,
        reason:
            "The label follows the result's `action`, which `importResult.ts` decides through " +
            '`failedButtonLabel` (`endAction`). Its Fix with AI opens the AI on the recorded run, which ' +
            'says more than a title and a reason.',
    },
};

/** Each hand-written Retry in one source, as its text. */
function retriesIn(file: string, source: string): string[] {
    const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
    const found: string[] = [];
    const visit = (node: ts.Node): void => {
        let text: string | undefined;
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
        else if (ts.isTemplateExpression(node)) text = node.head.text;
        else if (ts.isJsxText(node)) text = node.getText(sf);
        if (text !== undefined && RETRY_WORD.test(text)) found.push(text.trim());
        ts.forEachChild(node, visit);
    };
    visit(sf);
    return found;
}

const UI_FILES = workingTreeFiles('src/**/ui/**/*.ts', 'src/**/ui/**/*.tsx');

/**
 * The handler maps behind a progress window: each registers `openDebugLogs`, the window's other
 * failure button. The wizard and integrations maps get `fixOperationWithAi` through
 * `addIntegrationFlowHandlers`, pinned in that map's own test.
 */
const HOST_MAPS = workingTreeFiles('src/**/*.ts')
    .map((file) => ({ file, source: readFileSync(join(ROOT, file), 'utf8') }))
    .filter(({ source }) => /^\s*openDebugLogs:/m.test(source));

/** A host map that does not answer Fix with AI with the shared handler. */
function missingFix(maps: Array<{ file: string; source: string }>): string[] {
    return maps
        .filter(({ source }) => !/^\s*fixOperationWithAi: handleFixOperationWithAi,/m.test(source))
        .map(({ file }) => file);
}

/** `file` to its hand-written Retries, for every file that has one. */
function scan(files: Array<{ file: string; source: string }>): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const { file, source } of files) {
        const found = retriesIn(file, source);
        if (found.length > 0) out[file] = found;
    }
    return out;
}

const FOUND = scan(
    UI_FILES.map((file) => ({ file, source: readFileSync(join(ROOT, file), 'utf8') }))
);

describe('SOP: Retry only while a retry can help (PL-106)', () => {
    it('CONTROL: reads the ui tree, and sees the Retries the ledger allows', () => {
        expect(UI_FILES.length).toBeGreaterThan(100);
        expect(UI_FILES).toContain('src/core/ui/components/feedback/retryOrFix.ts');
        // A ledger file is found by the scan: the detector reads the place the answer would be.
        expect(FOUND['src/features/authentication/ui/steps/AdobeAuthStep.tsx']).toStrictEqual([
            'Retry Login',
        ]);
    });

    it('CONTROL: flags a planted Retry in each place a label is written', () => {
        const planted = [
            { file: 'src/x/ui/A.tsx', source: "const a = { label: 'Retry', onPress };" },
            { file: 'src/x/ui/B.tsx', source: 'const b = <Button>Retry</Button>;' },
            { file: 'src/x/ui/C.ts', source: 'const c = `Retry ${what}`;' },
            { file: 'src/x/ui/D.ts', source: "const d = 'Retrying the setup';" },
        ];
        expect(Object.keys(scan(planted))).toStrictEqual([
            'src/x/ui/A.tsx',
            'src/x/ui/B.tsx',
            'src/x/ui/C.ts',
        ]);
    });

    it('builds every other Retry through failedButtonLabel or retryOrFix', () => {
        const breaches = Object.entries(FOUND)
            .filter(([file, found]) => found.length > (LEDGER[file]?.count ?? 0))
            .map(([file, found]) => `${file}: ${found.join(', ')}`);
        expect(breaches).toStrictEqual([]);
    });

    it('registers fixOperationWithAi on every handler map behind a progress window', () => {
        // CONTROL: the scan finds the dashboard's map, and flags a planted host without it.
        expect(HOST_MAPS.map(({ file }) => file)).toContain(
            'src/features/dashboard/handlers/dashboardHandlers.ts',
        );
        expect(missingFix([{ file: 'x.ts', source: '    openDebugLogs: handleOpen,\n' }])).toStrictEqual([
            'x.ts',
        ]);
        expect(missingFix(HOST_MAPS)).toStrictEqual([]);
    });

    it('keeps no ledger entry the code no longer needs', () => {
        const stale = Object.entries(LEDGER)
            .filter(([file, { count }]) => (FOUND[file]?.length ?? 0) < count)
            .map(([file]) => file);
        expect(stale).toStrictEqual([]);
    });
});
