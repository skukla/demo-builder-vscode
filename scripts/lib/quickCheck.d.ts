/** Declarations for quickCheck.js (tsconfig.test.json has no allowJs). Keep in sync. */

export class CouldNotRun extends Error {}

/** Where logs, the jest report and the planted bug's record go, from the repo root. */
export const REPORTS: string;

/** The planted bug's record, from the repo root. */
export const STATE: string;

/** The parts of jest's `--json` report this reads. */
export interface JestReport {
    numPassedTests: number;
    numFailedTests: number;
    numPendingTests: number;
    numPassedTestSuites: number;
    numFailedTestSuites: number;
    numRuntimeErrorTestSuites: number;
    testResults: Array<{
        name: string;
        status: string;
        message: string;
        assertionResults: Array<{
            ancestorTitles: string[];
            title: string;
            status: string;
            failureMessages: string[];
        }>;
    }>;
}

export interface TestReading {
    /** Tests that ran, skipped ones left out. */
    ran: number;
    failed: number;
    /** Suites that did not load. */
    broken: number;
    /** Null when jest was stopped. */
    exitCode: number | null;
    passed: boolean;
    lines: string[];
}

export interface MutateResult {
    verdict: 'caught' | 'missed' | 'broke';
    /** What became of the file. */
    restored: string;
    lines: string[];
}

export function changedFiles(root: string): string[];

export function fileSizes(
    root: string,
    files: readonly string[]
): Array<{ file: string; limit: number; lines: number }>;

/** The paths under which no test file ran. */
export function pathsNotRun(root: string, report: JestReport, paths: readonly string[]): string[];

export function readReport(
    root: string,
    report: JestReport | undefined,
    exitCode: number | null
): TestReading;

export function restoreLeftover(root: string): string | undefined;

export function mutate(
    root: string,
    bug: { file: string; oldText: string; newText: string },
    runTests: () => Promise<TestReading>
): Promise<MutateResult>;
