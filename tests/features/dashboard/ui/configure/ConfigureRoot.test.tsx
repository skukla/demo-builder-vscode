/**
 * ConfigureRoot — an open Configure screen shows a save made elsewhere as it happens (AI-101).
 *
 * The owner had Configure open while an agent's `remove_custom_block_library` took a library off the
 * project, and the screen kept it ticked until reopened (2026-12-14). On `projectSaved` the root
 * reads the project again and hands it to the SAME screen, which merges it with anything the SC has
 * not saved (owner, 2026-12-15). It waits only while something is under way, a save above all.
 *
 * The screen is a stub here: what is under test is when the root reads and what it hands the
 * screen. The merge itself is in the hooks' suites (`*-followsSaves`, `useFollowedChoice`,
 * `useBlockLibrarySelection`) and `ConfigureScreen-followsSaves.test.tsx`.
 */

import { mockRequest, webviewClientHandlers } from '../../../../helpers/webviewClientMock';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { useState } from 'react';
import type { ConfigureScreenProps } from '@/features/dashboard/ui/configure/ConfigureScreen';
import { createMockProject } from '../../../../helpers/projectFake';

let mounts = 0;

jest.mock('@/features/dashboard/ui/configure/ConfigureScreen', () => ({
    ConfigureScreen: ({ project, onSettledChange }: ConfigureScreenProps) => {
        const [mount] = useState(() => (mounts += 1));
        return (
            <div>
                <p>
                    {project.customBlockLibraries?.map((lib) => lib.name).join(', ') ||
                        'No custom libraries'}
                </p>
                <p>{`Mount ${mount}`}</p>
                <button onClick={() => onSettledChange?.(false)}>Start Saving</button>
                <button onClick={() => onSettledChange?.(true)}>Finish Saving</button>
            </div>
        );
    },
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

async function press(name: string): Promise<void> {
    await act(async () => {
        await user().click(screen.getByRole('button', { name }));
    });
}

/** The next read waits until the test answers it. */
function holdNextRead(): (data: ConfigureRootData) => void {
    let answer: (data: ConfigureRootData) => void = () => undefined;
    mockRequest.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    return (data) => answer(data);
}

beforeEach(() => {
    mounts = 0;
    mockRequest.mockReset();
    mockRequest.mockResolvedValue(AFTER);
});

describe('ConfigureRoot', () => {
    it('shows the project as saved elsewhere, at once', async () => {
        render(<ConfigureRoot init={BEFORE} />);
        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();

        await savedElsewhere();

        expect(mockRequest).toHaveBeenCalledWith('configure-reload');
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    it('hands the new project to the screen that is open rather than starting a new one', async () => {
        render(<ConfigureRoot init={BEFORE} />);

        await savedElsewhere();

        expect(screen.getByText('Mount 1')).toBeInTheDocument();
    });

    it('reads nothing until a save is made elsewhere', () => {
        render(<ConfigureRoot init={BEFORE} />);

        expect(mockRequest).not.toHaveBeenCalled();
    });

    it('waits while a save is running here, and shows the change once it ends', async () => {
        render(<ConfigureRoot init={BEFORE} />);
        await press('Start Saving');

        await savedElsewhere();

        expect(mockRequest).not.toHaveBeenCalled();
        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();

        await press('Finish Saving');

        expect(mockRequest).toHaveBeenCalledTimes(1);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    // Review F1: a save can start while the read is on its way; it is not interrupted.
    it('holds a read that lands while a save runs here, and reads again once it ends', async () => {
        const answer = holdNextRead();
        render(<ConfigureRoot init={BEFORE} />);
        await savedElsewhere();

        await press('Start Saving');
        await act(async () => answer(AFTER));

        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();

        await press('Finish Saving');

        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    // Review C4: a read sent before a save here, landing after it ended, holds the project from
    // before that save; shown, it would put back what the SC just saved.
    it('drops a read that began before a save here, and reads again', async () => {
        const answer = holdNextRead();
        render(<ConfigureRoot init={BEFORE} />);
        await savedElsewhere();

        await press('Start Saving');
        await press('Finish Saving');
        await act(async () => answer(BEFORE));

        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    // Review F2: an agent's tool often saves twice; the second must not be lost to the first read.
    it('reads again for a save told while a read was on its way', async () => {
        const answer = holdNextRead();
        render(<ConfigureRoot init={BEFORE} />);
        await savedElsewhere();

        await savedElsewhere();
        await act(async () => answer(BEFORE));

        expect(mockRequest).toHaveBeenCalledTimes(2);
        expect(screen.getByText('No custom libraries')).toBeInTheDocument();
    });

    it('stays as it was when the read fails', async () => {
        mockRequest.mockRejectedValue(new Error('timed out'));
        render(<ConfigureRoot init={BEFORE} />);

        await savedElsewhere();

        expect(screen.getByText('No Such Blocks')).toBeInTheDocument();
    });
});
