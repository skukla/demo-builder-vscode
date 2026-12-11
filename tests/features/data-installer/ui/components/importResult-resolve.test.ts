/**
 * `resolveResult` — which outcome the import modal shows, and for which action.
 *
 * The rule worth not losing is stated in the module: the result is keyed on the
 * LAST ACTION, not on which request objects happen to hold values. Request
 * state persists after settling, so a fixed precedence replays an old outcome
 * over a new one — an earlier import's failure would outrank the dry run the
 * user just ran. Every case below therefore fixes the last action and leaves the
 * other requests holding stale values, which is the state the modal is really
 * in.
 */

import {
    resolveResult,
    type LastAction,
} from '@/features/data-installer/ui/components/importResult';
import {
    ACTIVATION,
    failed,
    idle,
    jobRecord,
    PACK_NAME,
    sources,
    succeeded,
} from './importResult.testUtils';
import { importSteps } from '@/features/data-installer/importSteps';
import { ErrorCode } from '@/types/errorCodes';
import { plainFailure } from '@/features/data-installer/plainFailure';
import { plain, type PlainText } from '@/core/utils/plainText';

describe('resolveResult — no action yet', () => {
    it.each([
        ['null', null],
        ['an action the switch does not name', 'rebuild' as LastAction],
    ])('shows nothing for %s, however much request state is lying around', (_label, action) => {
        expect(resolveResult(action, sources())).toBeNull();
    });
});

describe('resolveResult — dry run', () => {
    it('reports a pass as a success, saying nothing was written', () => {
        const result = resolveResult('dryRun', sources({ dryRun: succeeded({ valid: true }) }));

        expect(result).toEqual({
            thing: PACK_NAME,
            variant: 'success',
            title: 'Dry Run Passed',
            message: `${PACK_NAME} can be installed here. Nothing was written.`,
        });
    });

    it('reports a REFUSAL as a warning — it is the answer the button went to fetch', () => {
        const result = resolveResult(
            'dryRun',
            sources({ dryRun: succeeded({ valid: false, reason: 'Catalog is locked', shown: plain('Catalog is locked') }) })
        );

        expect(result).toMatchObject({
            variant: 'warning',
            title: 'Dry Run Found a Problem',
            message: 'Catalog is locked',
            // Step 03, S5: its main button is Fix with AI, as an install's problem is.
            action: 'fix',
        });
    });

    it('reports a transport failure as an error', () => {
        const result = resolveResult('dryRun', sources({ dryRun: failed('Request timed out') }));

        expect(result).toEqual({
            thing: PACK_NAME,
            variant: 'error',
            title: 'Dry Run Failed',
            // Walk F221: plain words, never the transport's.
            message: 'No answer came in time.',
            // PL-106: Retry while a retry can help; the failure did not say, so it may.
            action: 'retry',
        });
    });

    it.each([
        ['a retry cannot help', { retryable: false }],
        ['two retries have not helped', { retryable: true, retries: 2 }],
    ])('offers Fix with AI on a failure when %s (PL-106)', (_name, extra) => {
        const dryRun = { ...failed<{ valid: boolean }>('Request timed out'), failure: { message: plain('No answer.'), ...extra } };

        expect(resolveResult('dryRun', sources({ dryRun }))?.action).toBe('fix');
    });

    it('prefers the failure over a value the request is still holding', () => {
        const stale = { ...failed<{ valid: boolean }>('Request timed out'), value: { valid: true } };

        expect(resolveResult('dryRun', sources({ dryRun: stale }))?.title).toBe('Dry Run Failed');
    });

    it('shows nothing while the dry run has neither answered nor failed', () => {
        expect(resolveResult('dryRun', sources({ dryRun: idle() }))).toBeNull();
    });
});

describe('resolveResult — start and reset', () => {
    it.each([
        ['start', `Couldn't Install ${PACK_NAME}`],
        ['reset', `Couldn't Uninstall ${PACK_NAME}`],
    ])('%s reports its own wording for a request that never started', (action, title) => {
        const failure = failed<{ activationId: string }>('The service is unreachable');
        const result = resolveResult(
            action as LastAction,
            sources({ start: failure, reset: failure })
        );

        expect(result).toMatchObject({ variant: 'error', title });
    });

    // A handler's answer is plain already and shown as it is (PL-124 slice 5).
    const answered = <T,>(message: PlainText) => ({ ...failed<T>(''), failure: { message } });

    it('reads the START request when the last action was start', () => {
        const result = resolveResult(
            'start',
            sources({ start: answered(plain('start blew up')), reset: answered(plain('reset blew up')) })
        );

        expect(result?.message).toBe('start blew up');
    });

    it('reads the RESET request when the last action was reset', () => {
        const result = resolveResult(
            'reset',
            sources({ start: answered(plain('start blew up')), reset: answered(plain('reset blew up')) })
        );

        expect(result?.message).toBe('reset blew up');
    });

    it('shows the terminal record for THIS session’s job', () => {
        const result = resolveResult(
            'start',
            sources({ record: jobRecord(), startedActivation: ACTIVATION })
        );

        expect(result).toMatchObject({ variant: 'success', title: `${PACK_NAME} Installed` });
    });

    it('shows nothing while the record is still being watched', () => {
        const result = resolveResult(
            'start',
            sources({ record: jobRecord({ outcome: 'watching' }), startedActivation: ACTIVATION })
        );

        expect(result).toBeNull();
    });

    it('shows nothing for a terminal record belonging to a DIFFERENT job', () => {
        const result = resolveResult(
            'start',
            sources({ record: jobRecord(), startedActivation: 'act-999' })
        );

        expect(result).toBeNull();
    });

    it('shows nothing when there is no record at all', () => {
        const result = resolveResult('start', sources({ startedActivation: ACTIVATION }));

        expect(result).toBeNull();
    });
});

describe('resolveResult — a removal that was to save the changes first (step 05)', () => {
    const SAVED_NOTE = 'Saved to the Acme Demo pack. Bodea is unchanged.';

    it('says nothing was removed when the save failed, with a way back to the confirm', () => {
        const reset = { ...failed<{ activationId: string }>('The library is not answering.') };
        reset.failure = { message: plain('The library is not answering.'), code: ErrorCode.CHANGES_NOT_SAVED };

        expect(resolveResult('reset', sources({ reset }))).toEqual({
            thing: PACK_NAME,
            variant: 'error',
            title: "Couldn't Save Changes",
            message: 'Nothing was uninstalled.',
            details: ['The library is not answering.'],
            backToConfirm: true,
        });
    });

    // Review, 2026-11-10: the failure sits on Save Your Changes, which stays; it sat on Uninstall.
    it('an import replacing the demo\'s pack whose save failed keeps Save Your Changes, red, and runs nothing after it', () => {
        const start = { ...failed<{ activationId: string }>('The library is not answering.') };
        start.failure = { message: plain('The library is not answering.'), code: ErrorCode.CHANGES_NOT_SAVED };

        const result = resolveResult('start', sources({ start, replacing: { name: 'Version 1.1.0', dataTypes: ['products'] } }));

        // Step 03, S2: a stop is the failed title, "Couldn't Install <name>".
        expect(result).toMatchObject({ variant: 'error', title: `Couldn't Install ${PACK_NAME}`, lead: 'Nothing was uninstalled or installed.', backToConfirm: true });
        expect(result?.run).toMatchObject({
            replaces: 'Version 1.1.0',
            stoppedAt: 'saving-changes',
            perType: { products: 'error' },
            reason: 'The library is not answering.',
        });
        const run = result?.run;
        if (!run) throw new Error('no run');
        const steps = importSteps({ ...run, reason: run.shown ?? plainFailure(run.reason), installing: { name: 'My Luma', version: '1' } });
        expect(steps.map((s) => [s.label, s.status, s.problem?.text ?? s.line])).toEqual([
            ['Save Your Changes', 'error', 'The library is not answering.'],
            ['Uninstall Version 1.1.0', 'pending', 'Not run'],
            ['Install My Luma, 1', 'pending', 'Not run'],
            ['Verify Installation', 'pending', 'Not run'],
        ]);
    });

    it('CONTROL: any other failure to start is the plain one, back to the form', () => {
        const result = resolveResult('reset', sources({ reset: failed('The service said no.') }));

        expect(result?.title).toBe(`Couldn't Uninstall ${PACK_NAME}`);
        expect(result).not.toHaveProperty('backToConfirm');
    });

    // Step 03, S7: the run's Save Your Changes step says where they went (rule 3, a fact once).
    it('does not repeat where the changes went on a removal that finished', () => {
        const result = resolveResult('reset', sources({
            reset: succeeded({ activationId: ACTIVATION, savedNote: SAVED_NOTE }),
            record: jobRecord({ operation: 'reset', outcome: 'success', activationId: ACTIVATION }),
            startedActivation: ACTIVATION,
        }));

        expect(result).toEqual({ thing: PACK_NAME, variant: 'success', title: `${PACK_NAME} Uninstalled`, finished: true });
    });

    it('CONTROL: an import says nothing of it, whatever an earlier removal left', () => {
        const result = resolveResult('start', sources({
            start: succeeded({ activationId: ACTIVATION }),
            reset: succeeded({ activationId: 'older', savedNote: SAVED_NOTE }),
            record: jobRecord({ outcome: 'success', activationId: ACTIVATION }),
            startedActivation: ACTIVATION,
        }));

        expect(result).not.toHaveProperty('message');
    });
});
