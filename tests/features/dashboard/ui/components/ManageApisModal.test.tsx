/**
 * ManageApisModal Tests (Integrations redesign — Step 11: dashboard "Manage APIs" parity)
 *
 * The dashboard's live API-access modal for a DEPLOYED App Builder integration:
 *   - opens → fetches the org entitlement list ONCE via `listConsoleApis`
 *     (managed = always-on → `locked`; `added` = current extras → checked+removable);
 *   - check adds, uncheck removes; Apply posts `setConsoleApis` with the FULL
 *     desired optional set (dashboard semantics: posts IMMEDIATELY);
 *   - success closes the modal; failure shows an inline error and stays open;
 *   - adds are additive — there is NO removal affordance anywhere.
 *
 * Uses the REAL Modal + ApiAccessPicker (the integration surface under test)
 * over the shared Spectrum mock; only the webview client is mocked.
 *
 * Strict TDD: written BEFORE the component exists.
 */

import { act, screen, fireEvent, within } from '@testing-library/react';

import {
    ORG_APIS,
    applyButton,
    checkboxFor,
    flush,
    getClient,
    modal,
    renderModal,
} from './ManageApisModal.testUtils';

import { webviewClientHandlers } from '../../../../helpers/webviewClientMock';
import { NO_ANSWER_IN_TIME, PlainError } from '@/core/utils/plainText';
import type { OperationProgressPayload } from '@/types/webviewPayloads';

type RequestImpl = (type: string, payload?: unknown) => Promise<unknown>;

/** Default happy-path request routing; override per test for pending/failure shapes. */
function mockRequest(impl?: RequestImpl) {
    getClient().request.mockImplementation(
        impl ??
            ((type: string) => {
                if (type === 'listConsoleApis') {
                    return Promise.resolve({ success: true, data: { apis: ORG_APIS } });
                }
                return Promise.resolve({ success: true });
            })
    );
}

beforeEach(() => {
    jest.clearAllMocks();
});

describe('ManageApisModal', () => {
    describe('open/close lifecycle', () => {
        it('renders nothing and does NOT fetch while closed', () => {
            mockRequest();
            renderModal({ isOpen: false });

            expect(screen.queryByText('Manage APIs')).not.toBeInTheDocument();
            expect(getClient().request).not.toHaveBeenCalled();
        });

        it('fetches the org API list exactly once when opened', async () => {
            mockRequest();
            const { rerender, onClose } = renderModal();
            await flush();

            // Arity, not behaviour: the project-scoped call now passes an explicit
            // `undefined` payload. Identical to the handler; the pin follows the call
            // rather than the call contorting to preserve the pin.
            expect(getClient().request).toHaveBeenCalledWith('listConsoleApis', undefined);
            expect(getClient().request).toHaveBeenCalledTimes(1);

            // A re-render while open must NOT refetch.
            rerender(modal({ onClose }));
            await flush();
            expect(getClient().request).toHaveBeenCalledTimes(1);
        });

        it('Cancel closes without posting setConsoleApis', async () => {
            mockRequest();
            const { onClose } = renderModal();
            await flush();

            fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));

            expect(onClose).toHaveBeenCalledTimes(1);
            expect(getClient().request).not.toHaveBeenCalledWith(
                'setConsoleApis',
                expect.anything()
            );
        });
    });

    describe('list fetch states', () => {
        // From the first frame: the state mounts per opening, so nothing is drawn before the wait
        // and the wait keeps no bigger box (the first frame used to set it, 672px).
        it('is the wait, with no words, while the fetch is pending', () => {
            mockRequest(() => new Promise(() => {}));
            renderModal();

            expect(screen.getByRole('progressbar')).toBeInTheDocument();
            expect(screen.queryByText(/loading adobe apis/i)).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /^apply/i })).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        });

        it('names the integration in the title, not in a line under it', async () => {
            mockRequest(() => Promise.resolve({ success: true, data: { apis: ORG_APIS } }));
            renderModal();
            await flush();

            expect(screen.getByText('Manage APIs for erp-sync')).toBeInTheDocument();
            expect(screen.queryByText(/Manage Adobe API access/)).not.toBeInTheDocument();
        });

        it('shows an inline error when the fetch reports failure — modal stays open', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({ success: false, error: 'org unavailable' })
                    : Promise.resolve({ success: true })
            );
            const { onClose } = renderModal();
            await flush();

            expect(screen.getByText(/org unavailable/i)).toBeInTheDocument();
            expect(onClose).not.toHaveBeenCalled();
        });

        it('shows an inline error when the fetch rejects', async () => {
            mockRequest(() => Promise.reject(new PlainError(NO_ANSWER_IN_TIME, 'Request timeout')));
            renderModal();
            await flush();

            expect(screen.getByText('The Adobe APIs could not be listed: No answer came in time.')).toBeInTheDocument();
        });
    });

    describe('picker semantics', () => {
        it('lists managed entries as checked, disabled rows and free entries toggleable', async () => {
            mockRequest();
            renderModal();
            await flush();

            // Managed/always-on APIs render checked + disabled in the top Provided group.
            const managed = checkboxFor('API Mesh');
            expect(managed).toBeChecked();
            expect(managed).toBeDisabled();
            expect(screen.queryByTestId('api-provided-footnote')).toBeNull();

            const free = checkboxFor('Firefly Services');
            expect(free).not.toBeChecked();
            expect(free).not.toBeDisabled();
        });

        it('seeds previously-added APIs checked + removable (uncheck to remove)', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({
                          success: true,
                          data: { apis: ORG_APIS, added: ['FireflySDK'] },
                      })
                    : Promise.resolve({ success: true })
            );
            renderModal();
            await flush();

            const added = checkboxFor('Firefly Services');
            expect(added).toBeChecked(); // seeded from `added`
            expect(added).not.toBeDisabled(); // removable (not managed/locked)
            // Managed APIs render checked + disabled in the Provided group (never removable).
            const managed = checkboxFor('API Mesh');
            expect(managed).toBeChecked();
            expect(managed).toBeDisabled();
        });
    });

    describe('Apply', () => {
        it('is disabled until at least one NEW pick is made', async () => {
            mockRequest();
            renderModal();
            await flush();

            expect(applyButton()).toHaveAttribute('aria-disabled', 'true');

            fireEvent.click(checkboxFor('Firefly Services'));

            expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
        });

        it('posts setConsoleApis with the FULL desired optional set on add', async () => {
            mockRequest();
            renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            expect(getClient().request).toHaveBeenCalledWith('setConsoleApis', {
                apis: ['FireflySDK'],
            });
        });

        it('removing a previously-added API posts setConsoleApis WITHOUT it', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({
                          success: true,
                          data: { apis: ORG_APIS, added: ['FireflySDK', 'AssetsSDK'] },
                      })
                    : Promise.resolve({ success: true })
            );
            renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services')); // uncheck → remove
            fireEvent.click(applyButton());
            await flush();

            expect(getClient().request).toHaveBeenCalledWith('setConsoleApis', {
                apis: ['AssetsSDK'],
            });
        });

        it('stays disabled when reopened with existing added APIs and nothing changes', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({
                          success: true,
                          data: { apis: ORG_APIS, added: ['FireflySDK'] },
                      })
                    : Promise.resolve({ success: true })
            );
            renderModal();
            await flush();

            // No edit yet → Apply is a no-op.
            expect(applyButton()).toHaveAttribute('aria-disabled', 'true');
        });

        it('shows a busy state while the subscribe is in flight', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({ success: true, data: { apis: ORG_APIS } })
                    : new Promise(() => {})
            );
            renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            // The dialog is the wait: nothing but the spinner and the way out (owner, 2026-11-01).
            expect(screen.getByRole('progressbar')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
            expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        });

        it("shows the subscribe's own stage and step once it reports them, and a plain Applying before", async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({ success: true, data: { apis: ORG_APIS } })
                    : new Promise(() => {})
            );
            renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            expect(within(screen.getByRole('status')).getByText('Applying')).toBeInTheDocument();

            const progress: OperationProgressPayload = {
                id: 'console-apis',
                state: 'running',
                stage: 'Reading workspace credentials',
                step: 'Waiting on Adobe',
            };
            act(() => webviewClientHandlers.get('operationProgress')?.(progress));

            const status = within(screen.getByRole('status'));
            expect(status.getByText('Reading workspace credentials')).toBeInTheDocument();
            expect(status.getByText('Waiting on Adobe')).toBeInTheDocument();
            expect(status.queryByText('Applying')).not.toBeInTheDocument();
        });

        it('starts each apply as a NEW run: it never asks where an earlier run got to', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({ success: true, data: { apis: ORG_APIS } })
                    : new Promise(() => {})
            );
            renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            const asked = getClient().request.mock.calls.map(([type]: [string]) => type);
            expect(asked).toStrictEqual(['listConsoleApis', 'setConsoleApis']);
        });

        it('closes the modal on success', async () => {
            mockRequest();
            const { onClose } = renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            expect(onClose).toHaveBeenCalledTimes(1);
        });

        it('shows an inline error and stays open when the subscribe fails', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({ success: true, data: { apis: ORG_APIS } })
                    : Promise.resolve({ success: false, error: 'needs a product profile' })
            );
            const { onClose } = renderModal();
            await flush();

            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            // The title is the outcome, in red; the reason is plain body text over the list.
            expect(screen.getByText("Couldn't Update API Access")).toBeInTheDocument();
            expect(document.querySelector('.modal-status-icon')).not.toBeNull();
            expect(screen.getByText(/needs a product profile/i)).not.toHaveClass('text-negative');
            expect(screen.getByRole('checkbox', { name: /firefly/i })).toBeInTheDocument();
            expect(onClose).not.toHaveBeenCalled();
        });
    });

    // A failed read is the outcome under the large mark, the dialog's title above it (walk F222).
    describe('a failed read', () => {
        it('offers a Retry on failure that re-fires the fetch', async () => {
            getClient().request.mockResolvedValue({ success: false, error: 'boom' });
            renderModal();
            await flush();

            expect(screen.getByText("Couldn't Load Adobe APIs")).toHaveClass('result-outcome');
            expect(document.querySelector('.result-mark')).toHaveAttribute('data-status', 'error');
            expect(screen.getByText('boom')).toBeInTheDocument();
            const callsBefore = getClient().request.mock.calls.length;

            fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
            await flush();

            expect(getClient().request.mock.calls.length).toBeGreaterThan(callsBefore);
        });

        // PL-106: Retry only while a retry can help; Fix with AI once it cannot.
        it('offers Fix with AI in Retry\'s place when the read says a retry cannot help', async () => {
            getClient().request.mockResolvedValue({ success: false, error: 'boom', retryable: false });
            renderModal();
            await flush();

            expect(screen.queryByRole('button', { name: /^retry$/i })).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Fix with AI' }));

            expect(getClient().postMessage).toHaveBeenCalledWith('fixOperationWithAi', {
                failureTitle: "Couldn't Load Adobe APIs",
                reason: 'boom',
            });
        });

        it('offers Fix with AI once two retries have not helped', async () => {
            getClient().request.mockResolvedValue({ success: false, error: 'boom' });
            renderModal();
            await flush();

            fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
            await flush();
            fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));
            await flush();

            expect(screen.queryByRole('button', { name: /^retry$/i })).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Fix with AI' })).toBeInTheDocument();
        });
    });

    // Signed-out is NOT a retryable error — Retry re-runs the same unauthenticated
    // call. The house treatment (AdobeAuthStep) offers a sign-in action instead.
    describe('signed out offers sign-in, not Retry', () => {
        const signedOut = {
            success: false,
            error: 'Adobe Sign-In Required.',
            code: 'AUTH_REQUIRED',
        };

        it('shows Sign In with Adobe and NO Retry', async () => {
            getClient().request.mockResolvedValue(signedOut);
            renderModal();
            await flush();

            expect(screen.getByText('Sign In to Adobe')).toHaveClass('result-outcome');
            expect(document.querySelector('.result-mark')).toHaveAttribute('data-status', 'warning');
            expect(screen.getByText(/Adobe sign-in will open in your browser/)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /sign in with adobe/i })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /^retry$/i })).not.toBeInTheDocument();
        });

        it('re-fetches once sign-in resolves', async () => {
            getClient().request.mockResolvedValue(signedOut);
            renderModal();
            await flush();

            const before = getClient().request.mock.calls.length;
            fireEvent.click(screen.getByRole('button', { name: /sign in with adobe/i }));
            await flush();

            // The one Sign In itself, plus the reload it triggers.
            expect(getClient().request.mock.calls.length).toBeGreaterThan(before + 1);
            expect(
                getClient().request.mock.calls.some((c: unknown[]) => c[0] === 'authenticate')
            ).toBe(true);
        });

        it('still offers Retry for a NON-auth failure', async () => {
            getClient().request.mockResolvedValue({ success: false, error: 'network down' });
            renderModal();
            await flush();

            expect(screen.getByRole('button', { name: /^retry$/i })).toBeInTheDocument();
            expect(screen.queryByText('Sign In to Adobe')).not.toBeInTheDocument();
        });
    });

    // Phase 1b: the Steps layout. One large window from the read to the apply, at one height
    // (rule 14); a read with no list to show is its own small result window.
    describe('one window at one height', () => {
        it('is large and holds its height once the list is read', async () => {
            mockRequest();
            renderModal();
            await flush();

            expect(screen.getByRole('dialog')).toHaveAttribute('data-size', 'L');
            expect(screen.getByRole('dialog')).toHaveClass('is-locked');
        });

        it('keeps that height through the apply and its failure', async () => {
            mockRequest((type) =>
                type === 'listConsoleApis'
                    ? Promise.resolve({ success: true, data: { apis: ORG_APIS } })
                    : Promise.resolve({ success: false, error: 'needs a product profile' })
            );
            renderModal();
            await flush();
            fireEvent.click(checkboxFor('Firefly Services'));
            fireEvent.click(applyButton());
            await flush();

            expect(screen.getByRole('dialog')).toHaveClass('is-locked');
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        });

        it.each([
            ['a failed read', { success: false, error: 'boom' }],
            ['signed out', { success: false, error: 'Sign in.', code: 'AUTH_REQUIRED' }],
        ])('shows %s as a small result window with Close', async (_what, answer) => {
            getClient().request.mockResolvedValue(answer);
            renderModal();
            await flush();

            expect(screen.getByRole('dialog')).toHaveAttribute('data-size', 'S');
            expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
        });
    });

    /**
     * Step 05 — the modal edits ONE integration, not the project.
     *
     * It was already opened per-card (`setManageApisId(model.id)`) and already named
     * the integration in its copy, then sent both requests project-scoped. So the UI
     * promised per-integration and the write was project-wide — the plan's
     * "attribution discarded at the write", visible on screen.
     *
     * The no-componentId path is deliberately kept: step 06's project-level union
     * view is this same modal without one.
     */
    describe('per-integration scope (step 05)', () => {
        it("asks for THIS integration's rows", async () => {
            mockRequest();
            renderModal({ componentId: 'erp-sync' });
            await flush();

            expect(getClient().request).toHaveBeenCalledWith('listConsoleApis', {
                componentId: 'erp-sync',
            });
        });

        it('applies against THIS integration, not the project', async () => {
            mockRequest();
            renderModal({ componentId: 'erp-sync' });
            await flush();
            fireEvent.click(checkboxFor('AEM Assets'));
            fireEvent.click(applyButton());
            await flush();

            expect(getClient().request).toHaveBeenCalledWith(
                'setConsoleApis',
                expect.objectContaining({ componentId: 'erp-sync' })
            );
        });

        it('stays project-scoped when no integration is named', async () => {
            // Step 06 reuses this modal for the union view; that path must not start
            // sending an undefined componentId, which the handler would treat as a
            // real (empty) owner.
            mockRequest();
            renderModal();
            await flush();

            expect(getClient().request).toHaveBeenCalledWith('listConsoleApis', undefined);
        });
    });
});
