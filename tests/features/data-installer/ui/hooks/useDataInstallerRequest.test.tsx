/**
 * useDataInstallerRequest tests — the envelope contract.
 *
 * A handler that RETURNS `{success:false, error, code}` does not reject: the
 * communication manager puts the whole `HandlerResponse` in the response payload
 * (the `sendRawMessage` that echoes the handler `result`) and
 * `webviewClient.request` rejects only on a response carrying `message.error`,
 * which the manager sets only when the handler THROWS. So `useVSCodeRequest` resolves
 * with the envelope and leaves `error` null — a refusal from the guard reads as a
 * success unless something unwraps it.
 *
 * That is what this hook exists for, and why the connectivity line it replaces
 * reported "Connected" for every guard refusal. Both failure shapes — a thrown
 * transport error and a returned refusal — arrive here as one `failure`.
 *
 * Strict TDD: written BEFORE the hook exists.
 */

import '../../../../helpers/webviewClientMock';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

// Below the mock on purpose: `jest.mock` is hoisted above the imports of THIS
// module only, so the client must be imported after it to bind to the mock.
import { webviewClient } from '@/core/ui/utils/WebviewClient';
import { useDataInstallerRequest } from '@/features/data-installer/ui/hooks/useDataInstallerRequest';

const mockRequest = webviewClient.request as jest.Mock;

/**
 * The type and payload of the most recent request.
 *
 * `webviewClient.request(type, payload, timeoutMs)` takes a third argument the
 * hook leaves undefined, so asserting on the raw call array pins an argument
 * nothing here is about.
 */
function lastRequest(): { type: unknown; payload: unknown } {
    const call = mockRequest.mock.calls[mockRequest.mock.calls.length - 1] ?? [];
    return { type: call[0], payload: call[1] };
}

/** A probe that renders every field of the hook's return, plus a retry. */
function Probe(): React.JSX.Element {
    const { load, loading, value, failure, refused } = useDataInstallerRequest<{ items: string[] }>(
        'find-datapacks'
    );

    React.useEffect(() => {
        load({ includeCommunity: false });
    }, [load]);

    return (
        <div>
            <button type="button" onClick={() => load()}>
                Retry
            </button>
            <span data-testid="loading">{String(loading)}</span>
            <span data-testid="value">{value ? value.items.join(',') : 'none'}</span>
            <span data-testid="refused">{refused?.items ? refused.items.join(',') : 'none'}</span>
            <span data-testid="failure">{failure ? failure.message : 'none'}</span>
            <span data-testid="code">{failure?.code ?? 'none'}</span>
        </div>
    );
}

describe('useDataInstallerRequest', () => {
    beforeEach(() => {
        mockRequest.mockReset();
    });

    it('sends the payload it is given', async () => {
        mockRequest.mockResolvedValue({ success: true, data: { items: [] } });

        render(<Probe />);

        await waitFor(() =>
            expect(lastRequest()).toEqual({
                type: 'find-datapacks',
                payload: { includeCommunity: false },
            })
        );
    });

    it('unwraps a successful envelope to its data', async () => {
        mockRequest.mockResolvedValue({ success: true, data: { items: ['bodea', 'wknd'] } });

        render(<Probe />);

        await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('bodea,wknd'));
        expect(screen.getByTestId('failure')).toHaveTextContent('none');
        expect(screen.getByTestId('refused')).toHaveTextContent('none');
    });

    it('keeps what a refusal carried apart from a value that succeeded (DI-29)', async () => {
        mockRequest.mockResolvedValue({ success: false, error: 'None of it landed.', data: { items: ['bodea'] } });

        render(<Probe />);

        await waitFor(() => expect(screen.getByTestId('refused')).toHaveTextContent('bodea'));
        expect(screen.getByTestId('value')).toHaveTextContent('none');
        expect(screen.getByTestId('failure')).toHaveTextContent('None of it landed.');

        // A retry that got no answer says nothing about what the last one refused.
        mockRequest.mockRejectedValue(new Error('Request timeout: find-datapacks'));
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(screen.getByTestId('failure')).toHaveTextContent('No answer came in time.'));
        expect(screen.getByTestId('refused')).toHaveTextContent('none');
    });

    it('turns a RETURNED refusal into a failure, carrying its code', async () => {
        mockRequest.mockResolvedValue({
            success: false,
            error: 'Adobe sign-in is required.',
            code: 'AUTH_REQUIRED',
        });

        render(<Probe />);

        await waitFor(() =>
            expect(screen.getByTestId('failure')).toHaveTextContent('Adobe sign-in is required.')
        );
        expect(screen.getByTestId('code')).toHaveTextContent('AUTH_REQUIRED');
        expect(screen.getByTestId('value')).toHaveTextContent('none');
    });

    it('turns a THROWN transport error into a failure with no code, in plain words', async () => {
        mockRequest.mockRejectedValue(new Error('Request timeout: find-datapacks'));

        render(<Probe />);

        await waitFor(() =>
            // Walk F221: plain words, never the transport's (and never a handler's type name).
            expect(screen.getByTestId('failure')).toHaveTextContent(
                'No answer came in time.'
            )
        );
        expect(screen.getByTestId('code')).toHaveTextContent('none');
    });

    it('clears the failure when a retry succeeds', async () => {
        mockRequest.mockRejectedValueOnce(new Error('boom'));
        mockRequest.mockResolvedValue({ success: true, data: { items: ['bodea'] } });

        render(<Probe />);
        // A thrown error no one here wrote reads the fallback (PL-124 slice 5).
        await waitFor(() =>
            expect(screen.getByTestId('failure')).toHaveTextContent("Demo Builder couldn't tell what went wrong.")
        );

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

        await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('bodea'));
        expect(screen.getByTestId('failure')).toHaveTextContent('none');
    });

    it('reports loading while a request is in flight', async () => {
        let resolve: (value: unknown) => void = () => undefined;
        mockRequest.mockReturnValue(
            new Promise((r) => {
                resolve = r;
            })
        );

        render(<Probe />);

        await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('true'));

        resolve({ success: true, data: { items: [] } });

        await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    });
});

/**
 * `settled` answers "did anything come back yet", which no other field can:
 * a handler that returns no data on success leaves `value` null and `failure`
 * null, which is indistinguishable from "never ran".
 */
describe('settled', () => {
    function SettledProbe(): React.JSX.Element {
        const { load, settled } = useDataInstallerRequest('find-datapacks');
        return (
            <div>
                <button type="button" onClick={() => load()}>
                    Load
                </button>
                <span data-testid="settled">{String(settled)}</span>
            </div>
        );
    }

    beforeEach(() => {
        mockRequest.mockReset();
    });

    it('is false before anything has been asked for', () => {
        mockRequest.mockResolvedValue({ success: true });

        render(<SettledProbe />);

        expect(screen.getByTestId('settled')).toHaveTextContent('false');
    });

    it('is true once a response arrives, even one carrying no data', async () => {
        mockRequest.mockResolvedValue({ success: true });

        render(<SettledProbe />);
        fireEvent.click(screen.getByRole('button', { name: 'Load' }));

        await waitFor(() => expect(screen.getByTestId('settled')).toHaveTextContent('true'));
    });

    it('is true once a THROWN transport error arrives', async () => {
        mockRequest.mockRejectedValue(new Error('Request timeout: find-datapacks'));

        render(<SettledProbe />);
        fireEvent.click(screen.getByRole('button', { name: 'Load' }));

        await waitFor(() => expect(screen.getByTestId('settled')).toHaveTextContent('true'));
    });
});

/**
 * The optional halves of a failure are OMITTED, not set to undefined. A caller
 * asking `'code' in failure` — the reason the field exists, so the UI branches on
 * facts rather than message strings — must not be told yes for a refusal that
 * carried neither. Rendering `failure.code` cannot see the difference; the KEYS
 * can.
 */
describe('failure keys', () => {
    function KeysProbe(): React.JSX.Element {
        const { load, failure } = useDataInstallerRequest('validate-datapack-import');
        React.useEffect(() => {
            load({});
        }, [load]);
        return (
            <span data-testid="failure-keys">
                {failure ? Object.keys(failure).sort().join(',') : 'none'}
            </span>
        );
    }

    beforeEach(() => {
        mockRequest.mockReset();
    });

    it('carries message alone when the refusal states nothing else', async () => {
        mockRequest.mockResolvedValue({ success: false, error: 'Not configured.' });

        render(<KeysProbe />);

        await waitFor(() =>
            expect(screen.getByTestId('failure-keys')).toHaveTextContent('message')
        );
        expect(screen.getByTestId('failure-keys').textContent).toBe('message');
    });

    it('drops a code that is not a string rather than passing it through', async () => {
        // `HandlerResponse` is index-signed, so `code` arrives as `unknown` — a
        // handler answering with a number would otherwise reach the UI as one.
        mockRequest.mockResolvedValue({ success: false, error: 'Not configured.', code: 42 });

        render(<KeysProbe />);

        await waitFor(() =>
            expect(screen.getByTestId('failure-keys')).toHaveTextContent('message')
        );
        expect(screen.getByTestId('failure-keys').textContent).toBe('message');
    });
});

/**
 * `load` is rebuilt when `execute` is — and `useVSCodeRequest` rebuilds `execute`
 * on a change of `type`. Freezing it would send every later request to the
 * handler named on the first render.
 */
describe('the handler it sends to', () => {
    function TypeProbe({ type }: { type: string }): React.JSX.Element {
        const { load } = useDataInstallerRequest(type);
        return (
            <button type="button" onClick={() => load({ id: 'bodea' })}>
                Load
            </button>
        );
    }

    beforeEach(() => {
        mockRequest.mockReset();
        mockRequest.mockResolvedValue({ success: true, data: null });
    });

    it('follows the type it is currently given, not the first one', async () => {
        const { rerender } = render(<TypeProbe type="find-datapacks" />);

        rerender(<TypeProbe type="validate-datapack-import" />);
        fireEvent.click(screen.getByRole('button', { name: 'Load' }));

        await waitFor(() =>
            expect(lastRequest()).toEqual({
                type: 'validate-datapack-import',
                payload: { id: 'bodea' },
            })
        );
    });
});

/**
 * Whether a retry can help, and how many retries have not (PL-106): the screen offers Retry while
 * one can, and Fix with AI once it cannot or after two that did not.
 */
describe('retrying a failure', () => {
    function RetryProbe(): React.JSX.Element {
        const { load, failure } = useDataInstallerRequest('find-datapacks');
        React.useEffect(() => {
            load({});
        }, [load]);
        return (
            <div>
                <button type="button" onClick={() => load({})}>
                    Load Again
                </button>
                <span data-testid="retryable">{String(failure?.retryable)}</span>
                <span data-testid="retries">{String(failure?.retries ?? 0)}</span>
                <span data-testid="failure">{failure ? failure.message : 'none'}</span>
            </div>
        );
    }

    beforeEach(() => {
        mockRequest.mockReset();
    });

    it.each([
        ['a refusal a retry can help', { success: false, error: 'No answer.', retryable: true }, 'true'],
        ['a refusal a retry cannot help', { success: false, error: 'It broke.', retryable: false }, 'false'],
        ['a refusal that does not say', { success: false, error: 'It broke.' }, 'undefined'],
    ])('carries what the handler said for %s', async (_name, response, shown) => {
        mockRequest.mockResolvedValue(response);

        render(<RetryProbe />);

        await waitFor(() => expect(screen.getByTestId('failure')).not.toHaveTextContent('none'));
        expect(screen.getByTestId('retryable')).toHaveTextContent(shown);
    });

    it('reads a thrown timeout as one a retry can help', async () => {
        mockRequest.mockRejectedValue(new Error('Request timeout: find-datapacks'));

        render(<RetryProbe />);

        await waitFor(() => expect(screen.getByTestId('retryable')).toHaveTextContent('true'));
    });

    it('counts the loads started while a failure shows, and starts again after a success', async () => {
        mockRequest.mockResolvedValue({ success: false, error: 'No answer.', retryable: true });
        render(<RetryProbe />);
        await waitFor(() => expect(screen.getByTestId('failure')).toHaveTextContent('No answer.'));
        expect(screen.getByTestId('retries')).toHaveTextContent('0');

        fireEvent.click(screen.getByRole('button', { name: 'Load Again' }));
        await waitFor(() => expect(screen.getByTestId('retries')).toHaveTextContent('1'));
        fireEvent.click(screen.getByRole('button', { name: 'Load Again' }));
        await waitFor(() => expect(screen.getByTestId('retries')).toHaveTextContent('2'));

        mockRequest.mockResolvedValue({ success: true, data: null });
        fireEvent.click(screen.getByRole('button', { name: 'Load Again' }));
        await waitFor(() => expect(screen.getByTestId('failure')).toHaveTextContent('none'));

        mockRequest.mockResolvedValue({ success: false, error: 'No answer.', retryable: true });
        fireEvent.click(screen.getByRole('button', { name: 'Load Again' }));
        await waitFor(() => expect(screen.getByTestId('failure')).toHaveTextContent('No answer.'));
        expect(screen.getByTestId('retries')).toHaveTextContent('0');
    });

    it('does not count a load of something else as a retry (another pack opened)', async () => {
        function OtherProbe(): React.JSX.Element {
            const { load, failure } = useDataInstallerRequest('get-datapack-detail');
            return (
                <div>
                    <button type="button" onClick={() => load({ name: 'a' })}>Open A</button>
                    <button type="button" onClick={() => load({ name: 'b' })}>Open B</button>
                    <span data-testid="retries">{String(failure?.retries ?? 0)}</span>
                    <span data-testid="failure">{failure ? failure.message : 'none'}</span>
                </div>
            );
        }
        mockRequest.mockResolvedValue({ success: false, error: 'No answer.', retryable: true });
        render(<OtherProbe />);
        fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
        await waitFor(() => expect(screen.getByTestId('failure')).toHaveTextContent('No answer.'));
        fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
        await waitFor(() => expect(screen.getByTestId('retries')).toHaveTextContent('1'));

        fireEvent.click(screen.getByRole('button', { name: 'Open B' }));
        await waitFor(() => expect(screen.getByTestId('retries')).toHaveTextContent('0'));
    });
});
