/**
 * Configure reports itself unsettled while something is running or a question is open (AI-101).
 * A save made elsewhere is shown at once, merged with anything unsaved, except while one of these
 * is under way: each is a run or a window the new project must not arrive in the middle of. An
 * unsaved edit is NOT one of them (owner, 2026-12-15): the merge keeps it.
 */

import './ConfigureScreen.mocks';
import { mockRequest, webviewClientHandlers } from '../../../../helpers/webviewClientMock';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { ConfigureScreen } from '@/features/dashboard/ui/configure/ConfigureScreen';
import '@testing-library/jest-dom';
import { mockComponentsData, mockProject, selectSection } from './ConfigureScreen.testUtils';

Element.prototype.scrollIntoView = jest.fn();

const VALID = {
    headless: {
        ADOBE_COMMERCE_URL: 'https://example.com',
        ADOBE_COMMERCE_GRAPHQL_ENDPOINT: 'https://example.com/graphql',
    },
    'adobe-commerce-paas': { ADOBE_COMMERCE_ADMIN_USERNAME: 'admin' },
    'catalog-service': { ADOBE_CATALOG_API_KEY: 'test-key-123' },
};

function renderScreen(): jest.Mock {
    const onSettledChange = jest.fn();
    render(
        <Provider theme={defaultTheme}>
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={VALID}
                onSettledChange={onSettledChange}
            />
        </Provider>
    );
    return onSettledChange;
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRequest.mockReset();
    mockRequest.mockResolvedValue({ success: true });
});

it('stays settled with an unsaved edit', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const onSettledChange = renderScreen();

    selectSection('Adobe Commerce');
    await user.type(await screen.findByLabelText(/Commerce URL/i), '/x');

    expect(onSettledChange.mock.calls).toStrictEqual([[true]]);
});

it('is not settled while its own save runs, and settled again when it ends', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    let finish: (reply: { success: boolean }) => void = () => undefined;
    mockRequest.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const onSettledChange = renderScreen();

    await waitFor(() => expect(screen.getByText('Save Changes')).not.toBeDisabled());
    await user.click(screen.getByText('Save Changes'));
    expect(onSettledChange).toHaveBeenLastCalledWith(false);

    await act(async () => finish({ success: true }));
    expect(onSettledChange).toHaveBeenLastCalledWith(true);
});

it('is not settled while a deploy runs, and settled again when it ends', () => {
    const onSettledChange = renderScreen();
    expect(onSettledChange).toHaveBeenLastCalledWith(true);

    act(() => webviewClientHandlers.get('deployment-status')?.({ isDeploying: true }));
    expect(onSettledChange).toHaveBeenLastCalledWith(false);

    act(() => webviewClientHandlers.get('deployment-status')?.({ isDeploying: false }));
    expect(onSettledChange).toHaveBeenLastCalledWith(true);
});

it('is not settled while the Republish window is open', () => {
    const onSettledChange = renderScreen();

    act(() => {
        webviewClientHandlers.get('operationProgress')?.({
            id: 'configure-republish-storefront',
            state: 'running',
            stage: 'Adding block libraries',
        });
    });

    expect(screen.getByRole('dialog')).toHaveTextContent('Republishing Storefront');
    expect(onSettledChange).toHaveBeenLastCalledWith(false);
});

it('is not settled while the connection question is open, with nothing edited', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    mockRequest.mockResolvedValueOnce({ success: false, data: { installedDatapack: 'Luma' } });
    const onSettledChange = renderScreen();

    await waitFor(() => expect(screen.getByText('Save Changes')).not.toBeDisabled());
    await user.click(screen.getByText('Save Changes'));
    await screen.findByText('Change the Commerce Connection?');

    expect(onSettledChange).toHaveBeenLastCalledWith(false);
});
