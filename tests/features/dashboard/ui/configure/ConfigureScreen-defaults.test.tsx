/**
 * ConfigureScreen — what the screen does with the props the init payload may leave out,
 * and with the secrets the project already holds.
 *
 * An older project's payload carries no authoring choice; a project with one Commerce
 * Admin carries no admin choice. The screen fills both in itself, and an unchanged save
 * must not send the filled-in value back as though the SC had chosen it (PL-76).
 * A required secret the project already holds is complete although its field is blank.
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

const VALID = {
    headless: {
        ADOBE_COMMERCE_URL: 'https://example.com',
        ADOBE_COMMERCE_GRAPHQL_ENDPOINT: 'https://example.com/graphql',
    },
    'adobe-commerce-paas': { ADOBE_COMMERCE_ADMIN_USERNAME: 'admin' },
    'catalog-service': { ADOBE_CATALOG_API_KEY: 'test-key-123' },
};

/** VALID with the Catalog API key blank, as a stored secret arrives. */
const WITHOUT_CATALOG_KEY = { ...VALID, 'catalog-service': {} };

type Props = Partial<React.ComponentProps<typeof ConfigureScreen>>;

function renderScreen(props: Props = {}) {
    return render(
        <Provider theme={defaultTheme}>
            <ConfigureScreen project={mockProject} componentsData={mockComponentsData} {...props} />
        </Provider>
    );
}

function saveButton(): HTMLElement | null {
    return screen.getByText('Save Changes').closest('button');
}

function radio(value: string): HTMLInputElement | undefined {
    return (screen.getAllByRole('radio') as HTMLInputElement[]).find((r) => r.value === value);
}

/** Press Save once it is enabled and return the payload it sent. */
async function saveUnchanged(): Promise<unknown> {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await waitFor(() => expect(saveButton()).not.toBeDisabled());
    await user.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
    return mockRequest.mock.calls[0][1];
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRequest.mockReset();
    mockRequest.mockResolvedValue({ success: true });
});

describe('ConfigureScreen — an Edge Delivery project with no saved authoring choice', () => {
    it('opens on Experience Workspace', () => {
        renderScreen({ isEds: true });

        selectSection('Storefront');
        expect(radio('experience-workspace')?.checked).toBe(true);
        expect(radio('da-live-classic')?.checked).toBe(false);
    });

    it('sends no authoring experience when saved unchanged', async () => {
        renderScreen({ isEds: true, existingEnvValues: VALID });

        expect(await saveUnchanged()).not.toHaveProperty('authoringExperience');
    });
});

describe('ConfigureScreen — the Commerce Admin choice', () => {
    it('is not offered unless the payload says the project has one', () => {
        renderScreen();

        selectSection('Adobe Commerce');
        expect(
            screen.queryByRole('radiogroup', { name: 'Commerce Admin Interface' })
        ).not.toBeInTheDocument();
    });

    it('opens on Unified Shell when the project has the choice and none is saved', () => {
        renderScreen({ hasAdminChoice: true });

        selectSection('Adobe Commerce');
        expect(
            screen.getByRole('radiogroup', { name: 'Commerce Admin Interface' })
        ).toBeInTheDocument();
        expect(radio('unified-shell')?.checked).toBe(true);
        expect(radio('classic')?.checked).toBe(false);
    });
});

describe('ConfigureScreen — a required secret the project already holds', () => {
    it('does not block Save while its field is blank', async () => {
        renderScreen({
            existingEnvValues: WITHOUT_CATALOG_KEY,
            componentSecretFlags: { 'catalog-service': { ADOBE_CATALOG_API_KEY: true } },
        });

        await waitFor(() => expect(saveButton()).not.toBeDisabled());
    });

    it('blocks Save when the blank field is not the one held (the control)', () => {
        renderScreen({
            existingEnvValues: WITHOUT_CATALOG_KEY,
            componentSecretFlags: {
                'adobe-commerce-paas': { ADOBE_COMMERCE_ADMIN_USERNAME: true },
            },
        });

        expect(saveButton()).toBeDisabled();
    });
});
