import './ConfigureScreen.mocks';
import './ConfigureScreen.storeDiscoveryMocks';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Provider, defaultTheme } from '@adobe/react-spectrum';
import { ConfigureScreen } from '@/features/dashboard/ui/configure/ConfigureScreen';
import '@testing-library/jest-dom';
import type { ConfigureBlockLibraryChoices } from '@/types/webviewPayloads';
import {
    mockProject,
    mockComponentsData,
    selectSection,
    railTabLabels,
} from './ConfigureScreen.testUtils';

jest.mock('@/core/ui/hooks/useSelectableDefault', () => ({
    useSelectableDefault: jest.fn(() => ({})),
}));

// Mock layout components. The shell + rail are NOT mocked (direct-path imports) so the
// Authoring and Block Libraries tabs these tests click are the real ones.
jest.mock('@/core/ui/components/layout/PageFooter', () => ({
    PageFooter: ({ leftContent, rightContent }: any) => (
        <div data-testid="page-footer">
            <div data-testid="footer-left">{leftContent}</div>
            <div data-testid="footer-right">{rightContent}</div>
        </div>
    ),
}));

jest.mock('@/core/ui/components/layout/PageHeader', () => ({
    PageHeader: ({ title, subtitle }: any) => (
        <div data-testid="page-header">
            <h1>{title}</h1>
            {subtitle && <h3>{subtitle}</h3>}
        </div>
    ),
}));

jest.mock('@/features/components/ui/components/StoreConfigFieldRow', () => ({
    StoreConfigFieldRow: ({
        field,
        getFieldValue,
        updateField,
    }: {
        field: { key: string; label: string; required?: boolean };
        getFieldValue: (field: { key: string }) => string | boolean | undefined;
        updateField: (field: { key: string }, value: string) => void;
    }) => {
        const value = getFieldValue(field);
        const displayValue = value !== undefined && value !== null ? String(value) : '';
        return (
            <div id={`field-${field.key}`}>
                <label>
                    {field.label}
                    <input
                        type="text"
                        value={displayValue}
                        onChange={(e) => updateField(field, e.target.value)}
                    />
                </label>
            </div>
        );
    },
}));

Element.prototype.scrollIntoView = jest.fn();

const renderWithProvider = (component: React.ReactElement) => {
    return render(<Provider theme={defaultTheme}>{component}</Provider>);
};

// A valid config so the Save button is enabled.
const validConfig = {
    headless: {
        ADOBE_COMMERCE_URL: 'https://example.com',
        ADOBE_COMMERCE_GRAPHQL_ENDPOINT: 'https://example.com/graphql',
    },
    'adobe-commerce-paas': {
        ADOBE_COMMERCE_ADMIN_USERNAME: 'admin',
    },
    'catalog-service': {
        ADOBE_CATALOG_API_KEY: 'test-key-123',
    },
};

// What the extension offers one Edge Delivery project (typed to the real payload).
const blockLibraryChoices: ConfigureBlockLibraryChoices = {
    included: [],
    native: [],
    available: [
        {
            id: 'demo-builder-blocks',
            name: 'Demo Builder Blocks',
            description: 'Blocks for demos',
            type: 'standalone',
            source: { owner: 'acme', repo: 'demo-builder-blocks', branch: 'main' },
            stackTypes: ['eds-storefront'],
        },
    ],
    customDefaults: [],
};

describe('ConfigureScreen - Authoring Experience radio (EDS only)', () => {
    let mockRequest: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        const { webviewClient } = require('@/core/ui/utils/WebviewClient');
        mockRequest = webviewClient.request as jest.Mock;
        mockRequest.mockResolvedValue({ success: true });
    });

    it('renders the Authoring Experience radio group for an EDS project', () => {
        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                isEds
                authoringExperience="da-live-classic"
            />
        );

        selectSection('Storefront');
        expect(
            screen.getByRole('radiogroup', { name: 'Authoring Experience' })
        ).toBeInTheDocument();
        expect(screen.getByText('DA.live Classic')).toBeInTheDocument();
        expect(screen.getByText('Experience Workspace')).toBeInTheDocument();
    });

    it('adds a "Storefront" tab to the rail for EDS, last', () => {
        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                isEds
                authoringExperience="da-live-classic"
            />
        );

        expect(railTabLabels()).toEqual(['Adobe Commerce', 'Catalog Service', 'Storefront']);
    });

    it('adds NO "Storefront" tab for a non-EDS project (the control)', () => {
        renderWithProvider(
            <ConfigureScreen project={mockProject} componentsData={mockComponentsData} />
        );

        expect(railTabLabels()).not.toContain('Storefront');
    });

    it('defaults the selection to the initial authoringExperience value', () => {
        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                isEds
                authoringExperience="experience-workspace"
            />
        );

        selectSection('Storefront');
        const radios = screen.getAllByRole<HTMLInputElement>('radio');
        const ew = radios.find((r) => r.value === 'experience-workspace');
        const ue = radios.find((r) => r.value === 'da-live-classic');
        expect(ew?.checked).toBe(true);
        expect(ue?.checked).toBe(false);
    });

    it('does NOT render the radio group for a non-EDS project', () => {
        renderWithProvider(
            <ConfigureScreen project={mockProject} componentsData={mockComponentsData} />
        );

        expect(
            screen.queryByRole('radiogroup', { name: 'Authoring Experience' })
        ).not.toBeInTheDocument();
    });

    it('includes the changed authoringExperience in the save payload for EDS', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={validConfig}
                isEds
                authoringExperience="da-live-classic"
            />
        );

        // Flip to Experience Workspace
        selectSection('Storefront');
        const radios = screen.getAllByRole<HTMLInputElement>('radio');
        const ew = radios.find((r) => r.value === 'experience-workspace')!;
        await user.click(ew);

        await waitFor(() => {
            const saveButton = screen.getByText('Save Changes');
            expect(saveButton).not.toBeDisabled();
        });
        await user.click(screen.getByText('Save Changes'));

        await waitFor(() => {
            expect(mockRequest).toHaveBeenCalledWith(
                'save-configuration',
                expect.objectContaining({
                    authoringExperience: 'experience-workspace',
                })
            );
        });
    });

    // Once saved, a switch is the new starting point: switching back is a change (owner, 2026-10-17).
    it('sends the authoring experience switched back after an earlier switch was saved', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={validConfig}
                isEds
                authoringExperience="da-live-classic"
            />
        );
        selectSection('Storefront');
        const radio = (value: string) =>
            screen.getAllByRole<HTMLInputElement>('radio').find((r) => r.value === value)!;

        await user.click(radio('experience-workspace'));
        await user.click(screen.getByText('Save Changes'));
        await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(1));
        await user.click(radio('da-live-classic'));
        await waitFor(() => expect(screen.getByText('Save Changes')).not.toBeDisabled());
        await user.click(screen.getByText('Save Changes'));

        await waitFor(() => expect(mockRequest).toHaveBeenCalledTimes(2));
        expect(mockRequest.mock.calls[1][1]).toMatchObject({ authoringExperience: 'da-live-classic' });
    });

    // AI-101: an agent switched it while Configure was open; the SC had not touched it.
    it('shows an authoring experience saved elsewhere, and does not send it back', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const screenWith = (authoringExperience: 'da-live-classic' | 'experience-workspace') => (
            <Provider theme={defaultTheme}>
                <ConfigureScreen
                    project={mockProject}
                    componentsData={mockComponentsData}
                    existingEnvValues={validConfig}
                    isEds
                    authoringExperience={authoringExperience}
                />
            </Provider>
        );
        const { rerender } = render(screenWith('da-live-classic'));

        rerender(screenWith('experience-workspace'));
        selectSection('Storefront');

        const checked = screen.getAllByRole<HTMLInputElement>('radio').find((r) => r.checked);
        expect(checked?.value).toBe('experience-workspace');
        await user.click(screen.getByText('Save Changes'));
        await waitFor(() => expect(mockRequest).toHaveBeenCalled());
        expect(mockRequest.mock.calls[0][1]).not.toHaveProperty('authoringExperience');
    });

    it('sends no authoring experience the SC left as it was (PL-76)', async () => {
        // It used to ride on every EDS save, so a window opened before a flip made
        // elsewhere flipped it back.
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={validConfig}
                isEds
                authoringExperience="experience-workspace"
            />
        );

        await waitFor(() => {
            expect(screen.getByText('Save Changes')).not.toBeDisabled();
        });
        await user.click(screen.getByText('Save Changes'));

        await waitFor(() => {
            expect(mockRequest).toHaveBeenCalledWith('save-configuration', expect.anything());
        });
        expect(mockRequest.mock.calls[0][1]).not.toHaveProperty('authoringExperience');
    });

    it('saves a block library ticked on the Block Libraries tab, even after leaving the tab', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={validConfig}
                isEds
                blockLibraryChoices={blockLibraryChoices}
            />
        );

        selectSection('Storefront');
        await user.click(screen.getByRole('button', { name: /Demo Builder Blocks/ }));
        expect(screen.getByRole('button', { name: /Demo Builder Blocks/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        // Save submits every section, not the mounted one.
        selectSection('Adobe Commerce');
        await user.click(screen.getByText('Save Changes'));

        await waitFor(() => {
            expect(mockRequest).toHaveBeenCalledWith(
                'save-configuration',
                expect.objectContaining({
                    selectedBlockLibraries: ['demo-builder-blocks'],
                    customBlockLibraries: [],
                })
            );
        });
    });

    it('sends no block libraries when none was ticked or unticked', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={validConfig}
                isEds
                blockLibraryChoices={blockLibraryChoices}
            />
        );

        await waitFor(() => {
            expect(screen.getByText('Save Changes')).not.toBeDisabled();
        });
        await user.click(screen.getByText('Save Changes'));

        await waitFor(() => expect(mockRequest).toHaveBeenCalled());
        expect(mockRequest.mock.calls[0][1]).not.toHaveProperty('selectedBlockLibraries');
    });

    it('renders the authoring settings link inside the Authoring section', () => {
        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                isEds
                authoringExperience="da-live-classic"
            />
        );

        selectSection('Storefront');
        const authoringSection = screen
            .getByRole('radiogroup', { name: 'Authoring Experience' })
            .closest('#section-authoring-experience') as HTMLElement;
        expect(authoringSection).toBeInTheDocument();
        expect(
            within(authoringSection).getByText(/More authoring settings are in/i)
        ).toBeInTheDocument();
        expect(within(authoringSection).getByText('Extension Settings')).toBeInTheDocument();
    });

    it('posts open-eds-settings when the authoring settings link is clicked', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const { webviewClient } = require('@/core/ui/utils/WebviewClient');

        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                isEds
                authoringExperience="da-live-classic"
            />
        );

        selectSection('Storefront');
        await user.click(screen.getByText('Extension Settings'));

        expect(webviewClient.postMessage).toHaveBeenCalledWith('open-eds-settings');
    });

    it('no longer renders the old "Universal Editor settings" footer text', () => {
        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                isEds
                authoringExperience="da-live-classic"
            />
        );

        selectSection('Storefront');
        expect(
            screen.queryByText(/Universal Editor settings are configured in/i)
        ).not.toBeInTheDocument();
    });

    it('does NOT render the authoring settings link for a non-EDS project', () => {
        renderWithProvider(
            <ConfigureScreen project={mockProject} componentsData={mockComponentsData} />
        );

        expect(
            screen.queryByText(/More authoring settings are in/i)
        ).not.toBeInTheDocument();
    });

    it('does NOT include authoringExperience in the save payload for non-EDS', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

        renderWithProvider(
            <ConfigureScreen
                project={mockProject}
                componentsData={mockComponentsData}
                existingEnvValues={validConfig}
            />
        );

        await waitFor(() => {
            const saveButton = screen.getByText('Save Changes');
            expect(saveButton).not.toBeDisabled();
        });
        await user.click(screen.getByText('Save Changes'));

        await waitFor(() => {
            expect(mockRequest).toHaveBeenCalledWith(
                'save-configuration',
                expect.not.objectContaining({ authoringExperience: expect.anything() })
            );
        });
    });
});
