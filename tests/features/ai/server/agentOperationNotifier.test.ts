/**
 * The agent-operation notifier — visibility slice of the consent/visibility
 * design. Progress wraps the call; the OUTCOME lands in the window (quiet
 * status bar on success, warning toast on failure) because the agent's own
 * report may never reach the user.
 */

/**
 * The progress handle VS Code hands the task. A mock that omitted `report` made
 * the reporter unobservable — the wrapper still passed one and no assertion
 * could see what it did with it.
 */
const mockProgressReport = jest.fn();
const mockWithProgress = jest.fn(
    async (
        _opts: unknown,
        task: (progress: { report: (v: unknown) => void }) => Promise<unknown>
    ) => task({ report: (v: unknown) => mockProgressReport(v) })
);
const mockSetStatusBarMessage = jest.fn();
const mockShowWarningMessage = jest.fn();
const mockGetConfiguration = jest.fn();
const mockGetStateManager = jest.fn();
const mockOpenExternal = jest.fn();

// Own vscode mock: window, getConfiguration and openExternal forward to the suite's own mocks
//   (mockWithProgress, mockShowWarningMessage, ...), which the tests assert on; Uri.parse returns
//   {parsed}.
jest.mock(
    'vscode',
    () => ({
        window: {
            withProgress: (...a: unknown[]) =>
                mockWithProgress(...(a as [unknown, () => Promise<unknown>])),
            setStatusBarMessage: (...a: unknown[]) => mockSetStatusBarMessage(...a),
            showWarningMessage: (...a: unknown[]) => mockShowWarningMessage(...a),
        },
        workspace: {
            getConfiguration: (...a: unknown[]) => mockGetConfiguration(...a),
        },
        env: { openExternal: (...a: unknown[]) => mockOpenExternal(...a) },
        Uri: { parse: (value: string) => ({ parsed: value }) },
        ProgressLocation: { Notification: 15 },
    }),
    { virtual: true }
);

// The gate reads the open project's name through the locator. Left real it
// answers null in this harness, so the "no project" fallback was the only path
// any test could reach.
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: { getStateManager: (...a: unknown[]) => mockGetStateManager(...a) },
}));

import {
    createAgentConsentGate,
    createAgentOperationNotifier,
    phaseLine,
} from '@/features/ai/server/agentOperationNotifier';
import { alertCopyFor } from '@/features/ai/server/agentAlertCopy';
import { asRawText, asText } from '@/features/ai/server/mcpToolResult';
import { reportHandBack } from '@/core/utils/agentPhaseChannel';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import type { Logger } from '@/types/logger';
import type { StateManager } from '@/types/state';
import { createMockLogger } from '../../../helpers/loggerFake';
import { consentDetail, consentTitle } from './agentOperationNotifier.testUtils';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager, makeStateManager } from '../../../helpers/stateManagerFake';
import { plain } from '@/core/utils/plainText';

const logger = createMockLogger() as unknown as Logger;

beforeEach(() => {
    jest.clearAllMocks();
    // No project open — the fallback the rest of this suite reads against.
    mockGetStateManager.mockReturnValue(null);
});

describe('createAgentOperationNotifier', () => {
    // The card kept saying "Creating the project" for 27 minutes while the run
    // waited for the AEM Code Sync App and nobody was asked (2026-10-08).
    it('shows a hand-back raised mid-run as a toast whose button opens the page', async () => {
        const notifier = createAgentOperationNotifier(logger);
        mockShowWarningMessage.mockResolvedValueOnce('Install App');

        await notifier('create_project', async () => {
            reportHandBack({
                title: plain('install the AEM Code Sync GitHub App on acme/shop'),
                detail: plain('The run resumes by itself once it is installed.'),
                action: { label: 'Install App', url: 'https://github.com/apps/aem-code-sync' },
            });
            return { ok: true };
        });

        expect(mockShowWarningMessage).toHaveBeenCalledWith(
            'Agent: Waiting for you: install the AEM Code Sync GitHub App on acme/shop. ' +
                'The run resumes by itself once it is installed.',
            'Install App',
        );
        expect(mockOpenExternal).toHaveBeenCalledWith({ parsed: 'https://github.com/apps/aem-code-sync' });
    });

    it('opens nothing when the user closes a hand-back toast without pressing its button', async () => {
        // Dismissing the toast is not a request to open a browser tab.
        const notifier = createAgentOperationNotifier(logger);
        mockShowWarningMessage.mockResolvedValueOnce(undefined);

        await notifier('create_project', async () => {
            reportHandBack({
                title: plain('install the AEM Code Sync GitHub App on acme/shop'),
                detail: plain('The run resumes by itself once it is installed.'),
                action: { label: 'Install App', url: 'https://github.com/apps/aem-code-sync' },
            });
            return { ok: true };
        });
        await new Promise((resolve) => setImmediate(resolve));

        expect(mockShowWarningMessage).toHaveBeenCalledTimes(1);
        expect(mockOpenExternal).not.toHaveBeenCalled();
    });

    it('shows a hand-back that has nothing to open as a toast with no button', async () => {
        const notifier = createAgentOperationNotifier(logger);
        mockShowWarningMessage.mockResolvedValueOnce(undefined);

        await notifier('create_project', async () => {
            reportHandBack({
                title: plain('approve the sign-in in your browser'),
                detail: plain('The run resumes by itself once you have.'),
            });
            return { ok: true };
        });
        await new Promise((resolve) => setImmediate(resolve));

        expect(mockShowWarningMessage.mock.calls[0]).toStrictEqual([
            'Agent: Waiting for you: approve the sign-in in your browser. ' +
                'The run resumes by itself once you have.',
        ]);
        expect(mockOpenExternal).not.toHaveBeenCalled();
    });

    it('wraps the call in a named progress notification and returns its result', async () => {
        const notifier = createAgentOperationNotifier(logger);

        const result = await notifier('sync_storefront', async () => ({ ok: true }));

        expect(result).toEqual({ ok: true });
        // The AUTHORED phrase, not a transform of `sync_storefront`. The old
        // wording was "Sync storefront", which was ambiguous with the old sync_content
        // (this one pushes code to git; that one publishes to the CDN) — a
        // confusion `agentAlertCopy` already records for the consent dialog.
        expect(mockWithProgress).toHaveBeenCalledWith(
            expect.objectContaining({
                title: expect.stringContaining('Pushing the storefront to GitHub'),
            }),
            expect.any(Function)
        );
        expect(mockSetStatusBarMessage).toHaveBeenCalledWith(
            expect.stringContaining('Pushing the storefront to GitHub — done'),
            expect.any(Number)
        );
        expect(mockShowWarningMessage).not.toHaveBeenCalled();
    });

    // Walk F149 (2026-11-16): an agent's Commerce write flashed "Changing Commerce records — done"
    // while the SC ran a datapack check, and read as the check's. The flash opens "Agent:", as
    // every agent notice does (`agentNotice.ts`).
    it('says the finished call was the agent\'s', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('sync_storefront', async () => ({ ok: true }));

        expect(mockSetStatusBarMessage).toHaveBeenCalledWith(
            '$(check) Agent: Pushing the storefront to GitHub — done',
            expect.any(Number)
        );
    });

    // VS Code renders "title: phase", so a colon in the title made two
    // (owner, 2026-09-19).
    it('titles the card without a colon or ellipsis of its own', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('sync_storefront', async () => ({ ok: true }));

        expect(mockWithProgress).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Agent: Pushing the storefront to GitHub' }),
            expect.any(Function)
        );
    });

    // The card said "Deleting the Adobe workspace" without saying which (2026-09-21).
    it('names what the call acts on, in the card and in how it lands', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('delete_adobe_workspace', async () => ({ deleted: true }), {
            workspaceId: '4566',
            workspaceName: 'Stage',
        });

        expect(mockWithProgress).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Agent: Deleting the Stage workspace' }),
            expect.any(Function)
        );
        expect(mockSetStatusBarMessage).toHaveBeenCalledWith(
            expect.stringContaining('Deleting the Stage workspace — done'),
            expect.any(Number)
        );
    });

    it('drops a trailing ellipsis from a phase — the spinner already says it is working', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('redeploy_integration', async (report) => {
            report('Subscribing Adobe APIs…');
            report('Generating mesh configuration...');
            return undefined;
        });

        expect(mockProgressReport.mock.calls).toEqual([
            [{ message: 'Subscribing Adobe APIs' }],
            [{ message: 'Generating mesh configuration' }],
        ]);
    });

    it('says the call is waiting on the user, not done, when it hands back', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('republish', async () => asText({ needsAuth: 'github', message: 'for the agent' }));

        expect(mockShowWarningMessage).toHaveBeenCalledWith(
            'Agent: Republishing the storefront is waiting on you: Sign in to GitHub.'
        );
        expect(mockSetStatusBarMessage).not.toHaveBeenCalled();
    });

    it('says nothing when the call only asked the agent something', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('uninstall_datapack', async () => ({ ...asText({ error: 'You changed 1 thing.', code: 'CHANGES_NEED_ANSWER' }), isError: true }));
        await notifier('uninstall_datapack', async () => ({ ...asRawText('uninstall_datapack requires confirm:true to proceed.'), isError: true }));

        expect(mockShowWarningMessage).not.toHaveBeenCalled();
        expect(mockSetStatusBarMessage).not.toHaveBeenCalled();
    });

    it('lands a failed ANSWER as a failure, as it does a throw', async () => {
        const notifier = createAgentOperationNotifier(logger);

        const said = plain("The storefront's pages couldn't be published.");
        await notifier('republish', async () => asText({ success: false, error: said }, said));

        expect(mockShowWarningMessage).toHaveBeenCalledWith(
            "Agent: Republishing the storefront failed: The storefront's pages couldn't be published."
        );
        expect(mockSetStatusBarMessage).not.toHaveBeenCalled();
    });

    // The agent's answer can be a server's own words: the window never repeats them (PL-124).
    it('names a failed answer without its reason when the tool gave no sentence for the SC', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('write_commerce_rest', async () => asRawText('Error: HTTP 400 {"message":"x"}', { isError: true }));

        expect(mockShowWarningMessage).toHaveBeenCalledWith('Agent: Changing Commerce records failed.');
        const warned = (logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(warned.some((line) => line.includes('HTTP 400'))).toBe(true);
    });

    it('lands a failure as a warning toast and rethrows', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await expect(
            notifier('republish', async () => {
                throw new Error('CDN said no');
            })
        ).rejects.toThrow('CDN said no');

        // "Republish" alone never said republish WHAT — the single worst line
        // the 2026-08-25 narration audit found. A plain Error's own words stay
        // in the log, not the toast (PL-124).
        expect(mockShowWarningMessage).toHaveBeenCalledWith(
            'Agent: Republishing the storefront failed.'
        );
        const warned = (logger.warn as jest.Mock).mock.calls.map(([line]) => String(line));
        expect(warned.some((line) => line.includes('CDN said no'))).toBe(true);
        expect(mockSetStatusBarMessage).not.toHaveBeenCalled();
    });

    it('drops the services\' trailing dots from a phase line and keeps the step counter', () => {
        expect(phaseLine('Resetting repository to template (3/11)')).toBe('Resetting repository to template (3/11)');
        expect(phaseLine('Publishing to CDN…')).toBe('Publishing to CDN');
        expect(phaseLine('Published 49 pages to CDN')).toBe('Published 49 pages to CDN');
        expect(phaseLine('Site is live!')).toBe('Site is live!');
    });

    it('keeps the step counter that follows the dots, whatever its size and spacing', () => {
        expect(phaseLine('Publishing pages… (12/20)')).toBe('Publishing pages (12/20)');
        expect(phaseLine('Publishing pages...(2/5)')).toBe('Publishing pages(2/5)');
    });

    it('leaves dots that are not at the end of the line alone', () => {
        expect(phaseLine('Waiting... for Commerce to answer')).toBe(
            'Waiting... for Commerce to answer'
        );
    });

    it('trims what the dots leave behind at the end, and nothing at the start', () => {
        expect(phaseLine('  Publishing pages …')).toBe('  Publishing pages');
    });

    it("feeds the operation's own phase strings into the notification", async () => {
        // The reporter is the whole reason `run` takes an argument. Before it
        // existed the card could only ever show the tool's title while every
        // phase the operation reported went nowhere.
        const notifier = createAgentOperationNotifier(logger);

        await notifier('republish', async (report) => {
            report('Publishing 12 pages');
            return 'done';
        });

        expect(mockProgressReport).toHaveBeenCalledWith({ message: 'Publishing 12 pages' });
    });

    it('opens a non-cancellable notification, because nothing listens for a cancel', async () => {
        const notifier = createAgentOperationNotifier(logger);

        await notifier('republish', async () => undefined);

        expect(mockWithProgress).toHaveBeenCalledWith(
            expect.objectContaining({
                location: 15, // ProgressLocation.Notification
                cancellable: false,
            }),
            expect.any(Function)
        );
    });
});

describe('createAgentConsentGate', () => {
    /** Point the mocked config at a fixed consent-setting value. */
    function settingIs(value: boolean): void {
        mockGetConfiguration.mockReturnValue({
            get: jest.fn((key: string, dflt: unknown) =>
                key === 'ai.requireAgentConsent' ? value : dflt
            ),
        });
    }

    it('allows without any dialog when the setting is off (the headless escape hatch)', async () => {
        settingIs(false);
        const gate = createAgentConsentGate(logger);

        const verdict = await gate('delete_page', { path: '/x', confirm: true });

        expect(verdict).toEqual({ allowed: true });
        expect(mockShowWarningMessage).not.toHaveBeenCalled();
    });

    it('titles the dialog with AUTHORED copy, not the tool name', async () => {
        // delete_project's authored action is "Delete this project" — the tool
        // name would have read "Delete project", and the description would have
        // dragged in agent guidance behind it.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('delete_project', { confirm: true });

        expect(consentTitle(mockShowWarningMessage.mock.calls[0])).toBe(
            'Agent: Delete this project?'
        );
    });

    it('states the CONSEQUENCE, and never the agent-facing description', async () => {
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        // A description is still passed; it must not reach the dialog. Four
        // passes of transforming it still produced text a producer should not
        // have been shown, which is why the copy is authored instead.
        await gate(
            'delete_github_repo',
            { confirm: true },
            'Permanently delete a GitHub repository (irreversible). Requires confirm:true.'
        );

        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).toContain('Deletes the repository and its history on GitHub.');
        expect(detail).toContain("can't be undone");
        expect(detail).not.toContain('confirm:true');
        expect(detail).not.toContain('Permanently delete a GitHub repository');
    });

    it('says what is irreversible in plain words, not in a parenthetical', async () => {
        // "(irreversible)" survived every mechanical rule precisely because it
        // mattered. Authored copy says it as a sentence instead.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('cleanup_dalive_site', { confirm: true });

        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).toContain("can't be undone");
        expect(detail).not.toContain('(irreversible)');
    });

    it('falls back to the BARE TOOL NAME when nobody has written copy', async () => {
        // This used to assert a humanised name derived from the tool id. That
        // derivation is gone: a 2026-08-25 audit found it produced "Set project
        // pinned…", "Set setting…" and "Republish…" (republish WHAT?), so the
        // words a person reads are now authored per tool and there is no
        // transform to fall back to.
        //
        // The bare id is the deliberate replacement. It is visibly a fallback
        // rather than prose pretending to be authored copy — and unreachable in
        // practice, since AGENT_ALERT_COPY membership is what makes this gate
        // fire at all.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('some_unwritten_tool', { confirm: true });

        expect(consentTitle(mockShowWarningMessage.mock.calls[0])).toBe(
            'Agent: some_unwritten_tool?'
        );
    });

    it('shows the target the reader can CHECK, and hides the id they cannot', async () => {
        // The headline fix. This dialog used to print every scalar the schema
        // declared, in declaration order, so it led with a 19-digit Console id
        // and pushed the project's name to second place. Nobody can verify an
        // id against anything; everybody can verify a name.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('delete_adobe_project', {
            confirm: true,
            projectId: '4566206088344572345',
            projectName: 'bodea',
        });

        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).toContain('Project: bodea');
        expect(detail).not.toContain('4566206088344572345');
    });

    it('names the open project when the tool takes no argument naming it', async () => {
        // `republish` and `reset_project` act on whatever is
        // open and declare no target argument. Without this the dialog would ask
        // someone to approve an unnamed thing.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('republish', { confirm: true });

        // State is unavailable in this harness, so the line is absent rather
        // than wrong — the gate must still appear. That fallback is the
        // behaviour under test as much as the happy path is.
        expect(mockShowWarningMessage).toHaveBeenCalledTimes(1);
        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).toContain('Pushes the settings, code and every page live');
    });

    it('answers a ready refusal envelope when the dialog is dismissed or declined', async () => {
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue(undefined);
        const gate = createAgentConsentGate(logger);

        const verdict = await gate('reset_project', { projectName: 'demo', confirm: true });

        expect(verdict.allowed).toBe(false);
        const text = (verdict as { refusal: { content: Array<{ text: string }> } }).refusal
            .content[0].text;
        expect(text).toContain('declined');
        expect(text).toContain('reset_project');
        expect(text).toContain('demoBuilder.ai.requireAgentConsent');
        // The whole instruction, once: it is what the agent acts on next.
        expect(text).toBe(
            'The user declined "reset_project" in the VS Code consent dialog — the operation ' +
                'was NOT run. Ask the user how to proceed; do not retry without new ' +
                'instructions. (They can turn this dialog off with the ' +
                'demoBuilder.ai.requireAgentConsent setting, e.g. for unattended use.)'
        );
    });

    it('times out an unanswered dialog into a "nobody answered" refusal — never hangs (AI-5)', async () => {
        // The measured failure: a headless agent's confirm-gated call raised a
        // modal nobody was watching and the await blocked for four minutes of
        // probe timeout with no log line. The gate must answer on its own.
        jest.useFakeTimers();
        try {
            settingIs(true);
            mockShowWarningMessage.mockReturnValue(new Promise(() => undefined)); // never answered
            const gate = createAgentConsentGate(logger);

            const pending = gate('reset_project', { projectName: 'demo', confirm: true });
            await jest.advanceTimersByTimeAsync(TIMEOUTS.LONG);
            const verdict = await pending;

            expect(verdict.allowed).toBe(false);
            const text = (verdict as { refusal: { content: Array<{ text: string }> } }).refusal
                .content[0].text;
            expect(text).toContain('Nobody answered');
            expect(text).toContain('NOT run');
            expect(text).not.toContain('declined');
            expect(text).toBe(
                'Nobody answered the consent dialog for "reset_project" in the VS Code window, ' +
                    'so the operation was NOT run. The user may be away from that window — ' +
                    'tell them a consent dialog may still be open there, and retry only when ' +
                    'they are ready to answer it. (For unattended use they can turn the dialog ' +
                    'off with the demoBuilder.ai.requireAgentConsent setting.)'
            );
            // The wait names itself in the log BEFORE the dialog opens.
            expect(logger.info).toHaveBeenCalledWith(
                expect.stringContaining('awaiting the user consent dialog')
            );
        } finally {
            jest.useRealTimers();
        }
    });

    it('shows nothing but the target — not secrets, not flags, not structure', async () => {
        // The old contract rendered every scalar and masked the ones that looked
        // like credentials. The new one shows ONLY authored keys, so a secret is
        // excluded by construction rather than by a regex catching its name.
        // The mask stays as a second line of defence and is asserted separately.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('remove_block_from_library', {
            confirm: true,
            projectName: 'bodea',
            blockId: 'hero',
            githubToken: 'ghp_secret_value',
            unsafeHTML: `<div>${'x'.repeat(200)}</div>`,
            nested: { not: 'shown' },
        });

        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        // Labels, not schema field names — a producer approving this should not
        // have to decode `blockId`.
        expect(detail).toContain('Block id: hero');
        expect(detail).toContain('Project: bodea');
        expect(detail).not.toContain('blockId:');
        expect(detail).not.toContain('ghp_secret_value');
        expect(detail).not.toContain('confirm');
        expect(detail).not.toContain('x'.repeat(100));
        expect(detail).not.toContain('not: shown');
    });

    it('truncates a target value too long to read', async () => {
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('delete_page', { confirm: true, path: `/products/${'x'.repeat(200)}` });

        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).toContain('chars)');
        expect(detail).not.toContain('x'.repeat(100));
    });

    it('answers ALLOWED when the user clicks Allow', async () => {
        // Every other test here reads the dialog and none read the verdict, so
        // the gate could have refused a plain Allow and the suite stayed green.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        const verdict = await gate('delete_page', { path: '/x', confirm: true });

        expect(verdict).toEqual({ allowed: true });
    });

    it('opens the dialog MODAL, so it cannot sit unseen behind the editor', async () => {
        // A non-modal toast can be missed while the agent's client times out,
        // and a QuickPick dismisses on focus loss. Modal is answered, or the
        // refusal is explicit.
        settingIs(true);
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('delete_page', { path: '/x', confirm: true });

        expect(mockShowWarningMessage.mock.calls[0][1]).toEqual(
            expect.objectContaining({ modal: true })
        );
    });

    it('requires consent when the setting has never been written', async () => {
        // The default the extension ships with. A config that answers with the
        // caller's fallback is what an unset setting really looks like.
        mockGetConfiguration.mockReturnValue({
            get: jest.fn((_key: string, dflt: unknown) => dflt),
        });
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('delete_page', { path: '/x', confirm: true });

        expect(mockShowWarningMessage).toHaveBeenCalledTimes(1);
    });

    it('names the OPEN project for a tool that declares no target', async () => {
        // `republish` acts on whatever is open and takes no argument saying
        // which. Without the lookup the dialog asks someone to approve an
        // unnamed thing.
        settingIs(true);
        mockGetStateManager.mockReturnValue(makeStateManager(createMockProject({ name: 'bodea' })));
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('republish', { confirm: true });

        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).toContain('Project: bodea');
    });

    it('still opens the dialog when the project lookup fails', async () => {
        // Best-effort by design: a missing name costs the reader context, a
        // thrown error would cost them the gate entirely.
        settingIs(true);
        mockGetStateManager.mockReturnValue(
            createMockStateManager({
                getCurrentProject: jest.fn().mockRejectedValue(new Error('state unavailable')),
            } as Partial<jest.Mocked<StateManager>>)
        );
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        const verdict = await gate('republish', { confirm: true });

        expect(verdict).toEqual({ allowed: true });
        expect(mockShowWarningMessage).toHaveBeenCalledTimes(1);
        const detail = consentDetail(mockShowWarningMessage.mock.calls[0]);
        expect(detail).not.toContain('Project:');
        // Nothing stands in for the missing line: the consequence, and only that.
        expect(detail).toBe(alertCopyFor('republish')!.consequence);
    });

    it('adds no project line for an open project that has no name', async () => {
        settingIs(true);
        mockGetStateManager.mockReturnValue(makeStateManager(createMockProject({ name: '' })));
        mockShowWarningMessage.mockResolvedValue('Allow');
        const gate = createAgentConsentGate(logger);

        await gate('republish', { confirm: true });

        expect(consentDetail(mockShowWarningMessage.mock.calls[0])).toBe(
            alertCopyFor('republish')!.consequence
        );
    });

    it('reads the consent setting from the extension’s own section', async () => {
        settingIs(false);
        const gate = createAgentConsentGate(logger);

        await gate('republish', { confirm: true });

        expect(mockGetConfiguration).toHaveBeenCalledWith('demoBuilder');
    });
});
