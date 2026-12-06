/**
 * The pre-flight checks the window's reset asks, read through what each answers:
 * the DA.live guard's error, the org gate's arguments, and the AEM Code Sync App
 * check (installed, undetermined and advisory, or missing with its two questions).
 *
 * MOVED from `edsResetUI-appCheck.test.ts` on 2026-12-06, assertions unchanged
 * except where noted: those checks live in `edsResetPreflight.ts`, and a suite is
 * scored against the module it is named for, so the mutation run had stopped
 * counting them (edsResetPreflight fell to 36%, with the App check uncovered).
 * Still driven through the public entry point, `resetEdsProjectWithUI`. The
 * tests that read the undetermined check's log line stayed behind: the log-wording
 * ceiling is that file's.
 */

import {
    createAppCheckContext as createContext,
    createAppCheckProject as createProject,
    getInstallUrl,
    isAppInstalled,
    mockAuthService,
    mockEnsureAdobeIOAuth,
    mockEnsureDaLiveAuth,
    mockEnsureProjectOrgContext,
    runAppCheck as run,
    vscode,
} from './edsResetUI.testUtils';
import * as operationPrompt from '@/core/vscode/operationPrompt';

jest.setTimeout(5000);

jest.mock('@/features/eds/services/reset/edsResetService', () => ({
    executeEdsReset: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock('@/features/eds/services/reset/edsResetParams', () => ({
    ...jest.requireActual('@/features/eds/services/reset/edsResetParams'),
    extractResetParams: jest.fn().mockReturnValue({
        success: true,
        params: {
            repoOwner: 'test-owner',
            repoName: 'test-repo',
            daLiveOrg: 'test-org',
            daLiveSite: 'test-site',
            templateOwner: 'tmpl-owner',
            templateRepo: 'tmpl-repo',
        },
    }),
}));
// The App resolver retries an inconclusive answer after a real 2s delay.
jest.mock('@/core/utils/sleep');
// Passes through to the real one: read for the heading a hosting window shows.
jest.mock('@/core/vscode/operationPrompt', () => {
    const actual = jest.requireActual('@/core/vscode/operationPrompt');
    return { ...actual, askDuringOperation: jest.fn(actual.askDuringOperation) };
});

import { executeEdsReset } from '@/features/eds/services/reset/edsResetService';

const mockedReset = executeEdsReset as jest.MockedFunction<typeof executeEdsReset>;
const askSpy = jest.mocked(operationPrompt.askDuringOperation);

beforeEach(() => {
    jest.clearAllMocks();
    (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue(undefined);
    mockEnsureDaLiveAuth.mockResolvedValue({ authenticated: true });
    mockEnsureAdobeIOAuth.mockResolvedValue({ authenticated: true });
    mockEnsureProjectOrgContext.mockResolvedValue({ reachable: true });
    isAppInstalled.mockResolvedValue({ isInstalled: true });
});

describe('edsResetPreflight — the DA.live sign-in and the org gate', () => {
    it('answers the DA.live guard error verbatim, falling back only when it gave none', async () => {
        mockEnsureDaLiveAuth.mockResolvedValueOnce({
            authenticated: false,
            error: 'Token validation failed',
        });
        expect(await run(createProject())).toMatchObject({ error: 'Token validation failed' });

        mockEnsureDaLiveAuth.mockResolvedValueOnce({ authenticated: false, cancelled: true });
        expect(await run(createProject())).toMatchObject({
            error: 'DA.live authentication required',
            cancelled: true,
        });
    });

    it('hands the org gate the auth manager, the project and the logger', async () => {
        const project = createProject();
        const context = createContext();

        await run(project, context, { logPrefix: '[Dashboard]' });

        expect(mockEnsureProjectOrgContext).toHaveBeenCalledWith({
            authManager: mockAuthService,
            project,
            logger: context.logger,
            logPrefix: '[Dashboard]',
        });
    });
});

describe('edsResetPreflight — the AEM Code Sync check', () => {
    it('asks the App service about the extracted repo and continues when installed', async () => {
        await run(createProject());

        expect(isAppInstalled).toHaveBeenCalledWith('test-owner', 'test-repo');
        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
        expect(mockedReset).toHaveBeenCalled();
    });

    // EDS-23: an inner 400 cannot say the App is missing, so the reset goes on
    // without the install prompt.
    it('continues WITHOUT the install prompt on an inner 400', async () => {
        isAppInstalled.mockResolvedValue({ isInstalled: false, codeStatus: 400, transient: true });

        await run(createProject(), createContext());

        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
        expect(mockedReset).toHaveBeenCalled();
    });

    describe('when the App is NOT installed', () => {
        beforeEach(() => {
            isAppInstalled.mockResolvedValue({ isInstalled: false });
        });

        // Tightened on the move: both sentences of the warning, and the heading a
        // window hosting the reset shows above it.
        it('offers Install App / Continue Anyway', async () => {
            await run(createProject());

            expect(vscode.window.showWarningMessage).toHaveBeenLastCalledWith(
                expect.stringMatching(
                    /AEM Code Sync GitHub App is not installed.*code changes will not sync to the CDN/s,
                ),
                'Install App',
                'Continue Anyway',
            );
            expect(askSpy).toHaveBeenCalledWith(
                expect.objectContaining({ title: 'Install the AEM Code Sync App' }),
                'Install App',
                'Continue Anyway',
            );
        });

        it('Install App opens the install URL for THIS repo, then continues on Continue', async () => {
            // Two questions in order: the App warning, and the after-install Continue —
            // which is a question now, so it arrives on the same channel rather than as
            // an information message.
            (vscode.window.showWarningMessage as jest.Mock)
                .mockResolvedValueOnce('Install App')
                .mockResolvedValueOnce('Continue');

            const result = await run(createProject());

            expect(getInstallUrl).toHaveBeenCalledWith('test-owner', 'test-repo');
            expect(vscode.Uri.parse).toHaveBeenCalledWith(
                'https://github.com/apps/aem-code-sync/new?o=test-owner&r=test-repo',
            );
            expect(vscode.env.openExternal).toHaveBeenCalledTimes(1);
            // Through askDuringOperation now, so it reaches the progress modal when
            // one is narrating the reset; with none up it is this notification.
            expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
                expect.stringContaining('choose Continue'),
                'Continue',
                'Cancel',
            );
            // Added on the move: the heading a hosting window shows.
            expect(askSpy).toHaveBeenLastCalledWith(
                expect.objectContaining({ title: 'Finish Installing the App' }),
                'Continue',
                'Cancel',
            );
            expect(mockedReset).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });

        // Tightened on the move: Cancel is now the second answer on the warning
        // channel the after-install question uses (it was an information-message
        // answer nothing read, so the test ran on a dismissal).
        it('Install App then Cancel aborts, restoring the status before returning', async () => {
            (vscode.window.showWarningMessage as jest.Mock)
                .mockResolvedValueOnce('Install App')
                .mockResolvedValueOnce('Cancel');
            const statuses: string[] = [];

            const result = await run(createProject(), createContext(statuses));

            expect(result).toEqual({ success: false, cancelled: true });
            expect(mockedReset).not.toHaveBeenCalled();
            expect(statuses).toEqual(['resetting', 'running', 'running']);
        });

        it('Continue Anyway runs the reset without opening anything', async () => {
            (vscode.window.showWarningMessage as jest.Mock)
                .mockResolvedValueOnce('Continue Anyway');

            const result = await run(createProject());

            expect(vscode.env.openExternal).not.toHaveBeenCalled();
            expect(mockedReset).toHaveBeenCalled();
            expect(result.success).toBe(true);
        });

        it('dismissing the prompt aborts as cancelled', async () => {
            (vscode.window.showWarningMessage as jest.Mock)
                .mockResolvedValueOnce(undefined);
            const statuses: string[] = [];

            const result = await run(createProject(), createContext(statuses));

            expect(result).toEqual({ success: false, cancelled: true });
            expect(vscode.env.openExternal).not.toHaveBeenCalled();
            expect(mockedReset).not.toHaveBeenCalled();
            expect(statuses).toEqual(['resetting', 'running', 'running']);
        });
    });
});
