/**
 * The open Configure screen, handed the project as an agent just saved it (AI-101).
 *
 * The owner, 2026-12-15: "if I happen to have configure open, I'd see it." Every field the SC has
 * not edited shows the agent's value at once; a field they edited keeps theirs, and Save sends only
 * that edit. `ConfigureRoot` hands the new data to this same screen; here it is a rerender.
 */

import './ConfigureScreen.mocks';
import { mockRequest } from '../../../../helpers/webviewClientMock';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { ConfigureScreen } from '@/features/dashboard/ui/configure/ConfigureScreen';
import '@testing-library/jest-dom';
import { mockComponentsData, mockProject, selectSection } from './ConfigureScreen.testUtils';

Element.prototype.scrollIntoView = jest.fn();

function values(url: string, admin: string) {
    return {
        headless: {
            ADOBE_COMMERCE_URL: url,
            ADOBE_COMMERCE_GRAPHQL_ENDPOINT: 'https://example.com/graphql',
        },
        'adobe-commerce-paas': { ADOBE_COMMERCE_ADMIN_USERNAME: admin },
        'catalog-service': { ADOBE_CATALOG_API_KEY: 'test-key-123' },
    };
}

function screenWith(existingEnvValues: ReturnType<typeof values>) {
    return (
        <Provider theme={defaultTheme}>
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={existingEnvValues}
            />
        </Provider>
    );
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRequest.mockReset();
    mockRequest.mockResolvedValue({ success: true });
});

it("shows the agent's values, keeps the SC's edit, and saves only that edit", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const { rerender } = render(screenWith(values('https://example.com', 'admin')));
    selectSection('Adobe Commerce');
    const url = await screen.findByLabelText(/Commerce URL/i);
    await user.clear(url);
    await user.type(url, 'https://mine.example.com');

    rerender(screenWith(values('https://agent.example.com', 'agent-admin')));

    expect(screen.getByLabelText(/Commerce URL/i)).toHaveValue('https://mine.example.com');
    expect(screen.getByLabelText(/Admin Username/i)).toHaveValue('agent-admin');

    await waitFor(() => expect(screen.getByText('Save Changes')).not.toBeDisabled());
    await user.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    const sent = mockRequest.mock.calls[0][1] as { configChanges: Record<string, unknown> };
    // The URL edit also derives its GraphQL endpoint (`applyFieldUpdate`): both are the SC's.
    expect(sent.configChanges).toStrictEqual({
        headless: {
            ADOBE_COMMERCE_URL: 'https://mine.example.com',
            ADOBE_COMMERCE_GRAPHQL_ENDPOINT: 'https://mine.example.com/graphql',
        },
    });
});

// Review C3: once saved, a choice is the new starting point, so switching back is a change to send
// (owner, 2026-10-17). The Commerce Admin choice keeps that rule as the authoring one does.
it('sends the Commerce Admin choice switched back after an earlier switch was saved', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
        <Provider theme={defaultTheme}>
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={values('https://example.com', 'admin')}
                hasAdminChoice
                commerceAdminExperience="unified-shell"
            />
        </Provider>
    );
    selectSection('Adobe Commerce');

    await user.click(screen.getByRole('radio', { name: 'Classic UI' }));
    await user.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole('radio', { name: 'Unified Shell' }));
    await waitFor(() => expect(screen.getByText('Save Changes')).not.toBeDisabled());
    await user.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(2));
    expect(mockRequest.mock.calls[1][1]).toMatchObject({ commerceAdminExperience: 'unified-shell' });
});
