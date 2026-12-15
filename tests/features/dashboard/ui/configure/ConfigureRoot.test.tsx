/**
 * ConfigureRoot — an open Configure screen redrawn after a save made elsewhere (AI-101).
 *
 * The owner had Configure open while an agent's `remove_custom_block_library` took a library off the
 * project, and the screen kept it ticked until reopened (2026-12-14). On `projectSaved` the screen
 * asks for its data again once it is settled, and never while the SC has something unsaved.
 *
 * The screen itself is a stub here: what is under test is when the root re-reads and what it hands
 * the screen. Whether the real screen reports itself settled is `ConfigureScreen-operations.test.tsx`
 * and `hooks/useSettledReport.test.ts`.
 */

import { mockRequest, webviewClientHandlers } from '../../../../helpers/webviewClientMock';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { ConfigureScreenProps } from '@/features/dashboard/ui/configure/ConfigureScreen';
import { createMockProject } from '../../../../helpers/projectFake';

jest.mock('@/features/dashboard/ui/configure/ConfigureScreen', () => ({
    ConfigureScreen: ({ project, onSettledChange, initialSectionId, onSectionChange }: ConfigureScreenProps) => (
        <div>
            <p>
                {project.customBlockLibraries?.map((lib) => lib.name).join(', ') ||
                    'No custom libraries'}
            </p>
            <p>{`Opened on ${initialSectionId ?? 'the first section'}`}</p>
            <button onClick={() => onSettledChange?.(false)}>Edit</button>
            <button onClick={() => onSettledChange?.(true)}>Save</button>
            <button onClick={() => onSectionChange?.('block-libraries')}>Block Libraries</button>
        </div>
    ),
}));

// Below the mocks on purpose: they must register before the root binds to them.
import { ConfigureRoot, type ConfigureRootData } from '@/features/dashboard/ui/configure/ConfigureRoot';
import type { ConfigureComponentsData } from '@/types/webviewPayloads';

const LIBRARY = {
    name: 'No Such Blocks',
    source: { owner: 'acme', repo: 'no-such-blocks', branch: 'main' },
};
const COMPONENTS: ConfigureComponentsData = { frontends: [], backends: [], dependencies: [], envVars: {} };
const BEFORE: ConfigureRootData = {
    project: createMockProject({ customBlockLibraries: [LIBRARY] }),
    componentsData: COMPONENTS,
};
const AFTER: ConfigureRootData = {
    project: createMockProject({ customBlockLibraries: [] }),
    componentsData: COMPONENTS,
};

const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

/** The extension says the project was saved, and the read it prompts settles. */
async function savedElsewhere(): Promise<void> {
    await act(async () => {
        webviewClientHandlers.get('projectSaved')?.(undefined);
    });
}

beforeEach(() => {
    mockRequest.mockReset();
    mockRequest.mockResolvedValue(AFTER);
});

describe('ConfigureRoot', () => {
    it('redraws from the project when it was saved elsewhere and nothing here is unsaved', async () => {
        render(<ConfigureRoot init={BEFORE} />);
        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();

        await savedElsewhere();

        expect(mockRequest).toHaveBeenCalledWith('configure-reload');
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    it('keeps unsaved edits, and redraws once they are saved', async () => {
        render(<ConfigureRoot init={BEFORE} />);
        await user().click(screen.getByRole('button', { name: 'Edit' }));

        await savedElsewhere();

        expect(mockRequest).not.toHaveBeenCalled();
        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();

        await act(async () => {
            await user().click(screen.getByRole('button', { name: 'Save' }));
        });

        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    it('reads nothing until a save is made elsewhere', () => {
        render(<ConfigureRoot init={BEFORE} />);

        expect(mockRequest).not.toHaveBeenCalled();
    });

    // Review F1: the reply can land after the SC has begun an edit; the edit wins.
    it('keeps an edit begun while the read was on its way, and redraws once it is saved', async () => {
        let answer: (data: ConfigureRootData) => void = () => undefined;
        mockRequest.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
        render(<ConfigureRoot init={BEFORE} />);
        await savedElsewhere();

        await user().click(screen.getByRole('button', { name: 'Edit' }));
        await act(async () => answer(AFTER));

        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();

        await act(async () => {
            await user().click(screen.getByRole('button', { name: 'Save' }));
        });

        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    // Review F2: an agent's tool often saves twice; the second must not be lost to the first read.
    it('reads again for a save told while a read was on its way', async () => {
        let answer: (data: ConfigureRootData) => void = () => undefined;
        mockRequest.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
        render(<ConfigureRoot init={BEFORE} />);
        await savedElsewhere();

        await savedElsewhere();
        await act(async () => answer(BEFORE));

        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    // Review F4: a redraw opens on the section the SC was on, not the first.
    it('opens the redrawn screen on the section that was on screen', async () => {
        render(<ConfigureRoot init={BEFORE} />);
        expect(screen.getByText('Opened on the first section')).toBeInTheDocument();
        await user().click(screen.getByRole('button', { name: 'Block Libraries' }));

        await savedElsewhere();

        expect(screen.getByText('Opened on block-libraries')).toBeInTheDocument();
    });

    it('stays as it was when the read fails', async () => {
        mockRequest.mockRejectedValue(new Error('timed out'));
        render(<ConfigureRoot init={BEFORE} />);

        await savedElsewhere();

        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();
    });
});
