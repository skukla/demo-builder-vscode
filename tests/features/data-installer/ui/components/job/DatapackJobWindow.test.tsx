/**
 * The datapack job window (step 03, S4): a first install, one window per phase, in ONE dialog
 * container. Check wait, then the type table; Review Records (Back only); Dry Run's own small
 * window; the run; the small result that waits for Close, or "Couldn't Install Bodea" with Retry. A
 * window opened on a running job starts at its run, titled by what the job is for.
 *
 * Ported from `ImportDatapackModal.test.tsx`, `.targeting`, `-decisions` and `.lifecycle` for the
 * path that moved here: the project's instance and scope sent verbatim, a library pack naming its
 * store, the refusal shown verbatim, the result keyed on the last action, Run in Background, and
 * no instance.
 */

import { act, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import {
    answer,
    mockPostMessage,
    mockRequest,
    press,
    record,
    renderWindow,
    sends,
    sent,
    settle,
    shownStep,
    PROJECT_SCOPE,
} from './DatapackJobWindow.testUtils';
import { MATCHING_PREVIEW, kindChanges } from '../../../../../helpers/changePreviewFixtures';
import { findResult } from '../../../../../helpers/resultQueries';
import { DATAPACK_OPERATION_ID } from '@/core/utils/operationIds';
import { plain } from '@/core/utils/plainText';
import { TIMEOUTS } from '@/core/utils/timeoutConfig';
import { windowRoute } from '@/features/data-installer/ui/hooks/useImportWindow';

const button = (name: string) => screen.getByRole('button', { name });
const heading = (name: string) => screen.findByRole('heading', { name });

/** Open the window and let the check answer. */
async function openOnSummary(over: Parameters<typeof renderWindow>[0] = {}) {
    const view = renderWindow(over);
    await settle();
    await settle();
    return view;
}

beforeEach(() => {
    answer();
    mockPostMessage.mockClear();
});

it('hosts itself in a DialogContainer: a bare Dialog renders nothing', async () => {
    renderWindow();
    await settle();

    expect(screen.getAllByTestId('spectrum-dialog-container')).toHaveLength(1);
});

describe('the check', () => {
    it('waits on the house wait while the check reads Commerce, with only the way out', async () => {
        answer({}, ['preview-datapack-changes']);
        renderWindow();
        await settle();

        expect(screen.getAllByText('Reading from Commerce').length).toBeGreaterThan(0);
        expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
        expect(sent('preview-datapack-changes')).toEqual({
            datapackName: 'bodea',
            version: 'main',
        });
    });

    it('checks a library pack in the library', async () => {
        renderWindow({ source: 'library' });
        await settle();

        expect(sent('preview-datapack-changes')).toEqual({
            datapackName: 'bodea',
            version: 'main',
            source: 'library',
        });
    });
});

// Owner walk Q8 (2026-11-13): installing what the store already matches has nothing to do.
describe('a datapack the store already matches', () => {
    it('ends at "Bodea Is Up to Date", which waits for Close, with no Install and nothing started', async () => {
        answer({ preview: { success: true, data: MATCHING_PREVIEW } });
        const { onClose } = await openOnSummary();

        expect(await findResult('Bodea', 'Up to Date')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
        expect(sends('start-datapack-import')).toBe(0);
        // Walk F195 (owner, 2026-11-17): every result waits for Close.
        await act(async () => {
            jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
        });
        expect(onClose).not.toHaveBeenCalled();
        await press(button('Close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe('the summary', () => {
    it('is the type table: each type and its count, bare or added and updated', async () => {
        await openOnSummary();

        expect(await heading('Install Bodea')).toBeInTheDocument();
        const table = screen.getByRole('table');
        expect(within(table).getByRole('row', { name: /Categories/ })).toHaveTextContent('21');
        expect(within(table).getByRole('row', { name: /Products/ })).toHaveTextContent(
            '53 added, 3 updated'
        );
        expect(button('Review Records')).toBeInTheDocument();
        expect(button('Dry Run')).toBeInTheDocument();
        expect(button('Install')).toBeInTheDocument();
        expect(button('Cancel')).toBeInTheDocument();
    });

    // DI-36: with its companies and groups told apart, a whole pack can be in the store already.
    it('says it adds nothing new when the store already has all of it, with no empty table', async () => {
        answer({ preview: { success: true, data: { installed: false, kinds: [kindChanges('b2b_companies', { inStore: 3 })] } } });
        await openOnSummary();

        expect(await heading('Install Bodea')).toBeInTheDocument();
        expect(screen.getByText('Adds nothing new to the store. The demo starts using Bodea.')).toBeInTheDocument();
        expect(screen.queryByRole('table')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Review Records' })).toBeNull();
        expect(button('Install')).toBeInTheDocument();
    });

    it("offers no checkbox and no picker: the whole datapack goes to the project's store", async () => {
        await openOnSummary();

        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
        expect(screen.queryAllByTestId('spectrum-picker-select')).toHaveLength(0);
    });

    it('says when what installing changes could not be read, and still offers Install', async () => {
        answer({ preview: { success: false, error: 'Commerce did not answer.' } });
        await openOnSummary();

        expect(
            screen.getByText("What installing would change couldn't be read.")
        ).toBeInTheDocument();
        expect(button('Install')).toBeInTheDocument();
    });

    it('says so when the project names no Commerce instance, instead of a dead summary', async () => {
        answer({ target: { success: true, data: { projectName: 'demo-1' } } });
        await openOnSummary();

        expect(await findResult('Bodea', 'No Commerce Instance')).toBeInTheDocument();
        expect(screen.getByText(/Connect Commerce on the project dashboard/)).toBeInTheDocument();
        expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Close']);
    });
});

describe('Review Records', () => {
    it("lists the chosen type's records, read-only, with Back alone, and Back returns to the summary", async () => {
        await openOnSummary();

        await press(button('Review Records'));

        expect(sent('get-datapack-records')).toEqual({ datapackName: 'bodea', version: 'main' });
        expect(screen.getByText('Lab Equipment/Centrifuges')).toBeInTheDocument();
        await press(screen.getByRole('button', { name: /^Products/ }));
        expect(screen.getByText('BD-GLOVES')).toBeInTheDocument();
        expect(
            screen
                .getAllByRole('button', { name: /^(Back|Cancel|Close|Install)$/ })
                .map((b) => b.textContent)
        ).toEqual(['Back']);

        await press(button('Back'));

        expect(await heading('Install Bodea')).toBeInTheDocument();
        expect(screen.getByRole('table')).toBeInTheDocument();
    });
});

describe('Install', () => {
    it("sends the whole datapack to the project's instance and scope, verbatim", async () => {
        await openOnSummary();

        await press(button('Install'));

        expect(sent('start-datapack-import')).toEqual({
            datapackName: 'bodea',
            version: 'main',
            commerceInstance: 'inst',
            dataTypes: ['categories', 'products'],
            ...PROJECT_SCOPE,
        });
    });

    it('names the library as the store of a library pack', async () => {
        await openOnSummary({ source: 'library' });

        await press(button('Install'));

        expect(sent('start-datapack-import')).toMatchObject({
            datapackName: 'bodea',
            source: 'library',
        });
    });

    it('sends no scope when the project recorded none', async () => {
        answer({ target: { success: true, data: { instance: 'inst', projectName: 'demo-1' } } });
        await openOnSummary();

        await press(button('Install'));

        expect(sent('start-datapack-import')).not.toHaveProperty('websiteCode');
        expect(sent('start-datapack-import')).not.toHaveProperty('storeCode');
    });

    it('runs on the centred lines while the job runs, with Run in Background as the way out, which hands it over', async () => {
        answer({ statusAfter: record() });
        const { onClose } = await openOnSummary();

        await press(button('Install'));

        expect(await heading('Installing Bodea')).toBeInTheDocument();
        expect(shownStep().queryByTestId('import-run')).toBeNull();
        expect(shownStep().getByText('Preparing to install')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
        await press(button('Run in Background'));
        expect(mockPostMessage.mock.calls).toStrictEqual([
            // Running, then the result's own words (rule 21).
            [
                'backgroundOperation',
                {
                    id: DATAPACK_OPERATION_ID,
                    title: 'Installing Bodea',
                    doneTitle: 'Bodea Installed',
                    failedTitle: "Couldn't Install Bodea",
                },
            ],
        ]);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    // Owner, 2026-11-17 (walk F222): the result keeps the run's window, its title the datapack and
    // the outcome under a large mark in the body.
    it('ends clean in the run\'s own window, the outcome under its mark, and waits for Close', async () => {
        const { onClose } = await openOnSummary();

        await press(button('Install'));

        expect(await heading('Bodea')).toBeInTheDocument();
        expect(screen.getByText('Installed')).toHaveClass('result-outcome');
        // Small, as the question and the run before it (owner, 2026-11-20).
        expect(screen.getByRole('dialog')).toHaveAttribute('data-size', 'S');
        expect(screen.queryByTestId('import-run')).not.toBeInTheDocument();
        // Walk F195 (owner, 2026-11-17): every result waits for Close.
        await act(async () => {
            jest.advanceTimersByTime(TIMEOUTS.UI.RESULT_GLANCE * 3);
        });
        expect(onClose).not.toHaveBeenCalled();
        await press(button('Close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('ends a stopped run as "Couldn\'t Install Bodea" on its steps, with Retry, which starts it again', async () => {
        answer({
            statusAfter: record({
                outcome: 'partial',
                perType: { categories: 'success', products: 'error' },
                stoppedAt: 'products',
                reason: 'Commerce did not respond to V1/products: timed out',
                retryable: true,
            }),
        });
        await openOnSummary();
        await press(button('Install'));

        expect(await findResult('Bodea', "Couldn't Install")).toBeInTheDocument();
        expect(screen.getByTestId('import-run')).toBeInTheDocument();
        // Walk F221: plain words on the row, no API route.
        expect(screen.getByText('Commerce stopped answering while products were installing.')).toBeInTheDocument();
        expect(screen.queryByText(/V1\//u)).toBeNull();

        await press(button('Retry'));

        expect(sends('start-datapack-import')).toBe(2);
    });

    it('shows a refused start verbatim', async () => {
        answer({
            start: { success: false, error: 'Invalid input. Must provide one of: (datapack_name)' },
        });
        await openOnSummary();

        await press(button('Install'));

        expect(await findResult('Bodea', "Couldn't Install")).toBeInTheDocument();
        expect(screen.getByText(/Must provide one of/)).toBeInTheDocument();
    });
});

describe('Dry Run', () => {
    it('answers Passed in its own window, Back and Install, and Install starts the same install', async () => {
        await openOnSummary();

        await press(button('Dry Run'));

        expect(await findResult('Bodea', 'Dry Run Passed')).toBeInTheDocument();
        expect(
            screen.getByText('Bodea can be installed here. Nothing was written.')
        ).toBeInTheDocument();
        expect(sent('validate-datapack-import')).toEqual({
            datapackName: 'bodea',
            version: 'main',
            commerceInstance: 'inst',
            dataTypes: ['categories', 'products'],
            ...PROJECT_SCOPE,
        });
        await press(button('Install'));
        expect(sends('start-datapack-import')).toBe(1);
    });

    const PROBLEM = {
        validate: {
            success: true,
            data: {
                valid: false,
                reason: "Bodea's products name an attribute set Commerce doesn't have.",
                shown: plain("Bodea's products name an attribute set Commerce doesn't have."),
            },
        },
    };

    // Step 03, S5: the install's ending buttons, Close, Back and Fix with AI (accent, last).
    it('answers Found a Problem with the reason, Close, Back and Fix with AI last', async () => {
        answer(PROBLEM);
        await openOnSummary();

        await press(button('Dry Run'));

        expect(await findResult('Bodea', 'Dry Run Found a Problem')).toBeInTheDocument();
        expect(screen.getByText(/attribute set Commerce doesn't have/)).toBeInTheDocument();
        const names = screen.getAllByRole('button').map((b) => b.textContent);
        expect(names.slice(-3)).toEqual(['Close', 'Back', 'Fix with AI']);
        // The Modal's footer button: accent is its primary class, the hint its hover text.
        expect(button('Fix with AI')).toHaveClass('modal-button-primary');
        expect(button('Fix with AI')).toHaveAttribute(
            'title',
            'Opens your AI assistant on this problem'
        );
        expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        await press(button('Back'));
        expect(await heading('Install Bodea')).toBeInTheDocument();
    });

    it('asks the extension for the dry run’s Fix with AI, sending nothing of the window', async () => {
        answer(PROBLEM);
        await openOnSummary();
        await press(button('Dry Run'));
        await findResult('Bodea', 'Dry Run Found a Problem');

        await press(button('Fix with AI'));

        expect(sent('fix-datapack-import-with-ai')).toEqual({ from: 'dry-run' });
    });

    // Step-07 P5 (S8): nothing to fix is said in the window, as a problem line, not dropped.
    it('says so in the window when the dry run has nothing to fix', async () => {
        answer(PROBLEM);
        const given = mockRequest.getMockImplementation();
        mockRequest.mockImplementation(async (type: string, payload?: { confirm?: boolean }) =>
            type === 'fix-datapack-import-with-ai'
                ? { success: false, error: 'The last Dry Run found no problem to fix.' }
                : given?.(type, payload)
        );
        await openOnSummary();
        await press(button('Dry Run'));
        await findResult('Bodea', 'Dry Run Found a Problem');

        await press(button('Fix with AI'));

        expect(await screen.findByText('The last Dry Run found no problem to fix.')).toHaveClass('dialog-problem');
    });

    it('answers Failed with Back and Retry, and Retry runs it again', async () => {
        answer({ validate: { success: false, error: 'Commerce could not be reached.' } });
        await openOnSummary();
        await press(button('Dry Run'));

        expect(await findResult('Bodea', 'Dry Run Failed')).toBeInTheDocument();
        await press(button('Retry'));

        expect(sends('validate-datapack-import')).toBe(2);
    });

    // The rule `importResult.ts` keeps: request state persists after settling, so a fixed
    // precedence would replay the refused start over the Dry Run just pressed.
    it('shows the Dry Run just pressed, never an earlier refused start', async () => {
        answer({ start: { success: false, error: 'Refused.' } });
        await openOnSummary();
        await press(button('Install'));
        expect(await findResult('Bodea', "Couldn't Install")).toBeInTheDocument();
        await press(button('Back'));

        await press(button('Dry Run'));

        expect(await findResult('Bodea', 'Dry Run Passed')).toBeInTheDocument();
    });
});

describe('a window opened on a running job', () => {
    it('starts at its run, titled by what the job is for, and never checks', async () => {
        answer({ statusBefore: record({ purpose: 'restore', datapackName: 'my-luma' }) });
        renderWindow({
            id: { name: 'my-luma', version: 'v2' },
            displayName: 'My Luma',
            startsAt: 'run',
        });
        await settle();

        expect(await heading('Restoring My Luma')).toBeInTheDocument();
        expect(shownStep().getByText('Preparing to install')).toBeInTheDocument();
        expect(sends('preview-datapack-changes')).toBe(0);
        expect(button('Run in Background')).toBeInTheDocument();
    });

    it('ends on the result titled for its purpose', async () => {
        answer({
            statusBefore: record({
                purpose: 'undo',
                outcome: 'success',
                perType: { categories: 'success', products: 'success' },
            }),
        });
        renderWindow({ displayName: 'My Luma', startsAt: 'run' });
        await settle();
        await settle();

        expect(await findResult('My Luma', 'Last Save Undone')).toBeInTheDocument();
    });

    it('an install window that finds a job running picks it up at its run', async () => {
        answer({ statusBefore: record() }, ['preview-datapack-changes']);
        renderWindow();
        await settle();

        expect(await heading('Installing Bodea')).toBeInTheDocument();
        expect(button('Run in Background')).toBeInTheDocument();
    });
});

/**
 * The status poll moves a running job's window forward, and must stop once it ends: both directions
 * are pinned, since a test that only proves it starts passes as well when the stop is gone. Ported
 * from `ImportDatapackModal-decisions.test.tsx` and `.lifecycle`.
 */
describe('the status poll', () => {
    const statusReads = () => sends('get-datapack-import-status');
    const tick = (ms: number) =>
        act(async () => {
            jest.advanceTimersByTime(ms);
        });

    it('reads the status once on open, and polls while a job runs', async () => {
        answer({ statusBefore: record() });
        renderWindow({ startsAt: 'run' });
        await settle();
        await settle();

        const before = statusReads();
        await tick(2000);
        await settle();
        expect(statusReads()).toBeGreaterThan(before);
    });

    it('never polls for a job that is not running, and a fresh window greets nothing finished', async () => {
        answer({ statusBefore: record({ outcome: 'success', perType: { categories: 'success' } }) });
        await openOnSummary();

        expect(statusReads()).toBe(1);
        expect(await heading('Install Bodea')).toBeInTheDocument();
        await tick(6000);
        expect(statusReads()).toBe(1);
    });

    it('re-reads the status as soon as a start is accepted', async () => {
        answer({ statusAfter: record() });
        await openOnSummary();
        const before = statusReads();

        await press(button('Install'));

        expect(statusReads()).toBeGreaterThan(before);
    });
});

it('just closes when no job is running', async () => {
    const { onClose } = await openOnSummary();

    await press(button('Cancel'));

    expect(mockPostMessage.mock.calls).toStrictEqual([]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockRequest).not.toHaveBeenCalledWith('start-datapack-import', expect.anything());
});

/**
 * Which job the window opens on (S4, S6, S7): every path is the job window now. Another version of
 * the held datapack is a switch in Install's words; the same version again, reached on screen only
 * when Demo Builder has no record of it (Restore stands in Install's place otherwise), installs in
 * place, as the handler does: nothing is replaced.
 */
describe('windowRoute', () => {
    const id = { name: 'bodea', version: 'main' };
    const luma = { name: 'luma', version: 'v1', store: 'library' as const };
    const bodea = { name: 'bodea', version: 'eds-compatible', store: 'library' as const };
    it.each([
        ['a first install, the project holding no datapack', { id }, 'install'],
        ['a run opened by Undo or Restore', { id, holding: { pack: luma, recorded: true }, opensOn: 'run' as const }, 'watch'],
        ['Uninstall', { id, holding: { pack: luma, recorded: true }, opensOn: 'remove' as const }, 'uninstall'],
        ['Restore, from its check', { id, holding: { pack: luma, recorded: true }, opensOn: 'restore' as const }, 'restore'],
        ['a switch over another datapack Demo Builder installed', { id, holding: { pack: luma, recorded: true } }, 'switch'],
        ['another datapack with nothing to uninstall it by: an install', { id, holding: { pack: luma, recorded: false } }, 'install'],
        ['another version of the datapack the project holds', { id, holding: { pack: bodea, recorded: true } }, 'version'],
        ['another version with nothing to uninstall it by: an install', { id, holding: { pack: bodea, recorded: false } }, 'install'],
        ['the same version again: an install in place', { id, holding: { pack: { ...bodea, version: 'main' }, recorded: true } }, 'install'],
    ])('%s', (_name, opened, route) => {
        expect(windowRoute(opened)).toBe(route);
    });
});
