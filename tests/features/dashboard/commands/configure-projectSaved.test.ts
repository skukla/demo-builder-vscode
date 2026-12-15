/**
 * ConfigureProjectWebviewCommand — an open Configure screen learns of a save made elsewhere (AI-101).
 *
 * An agent's `remove_custom_block_library` took a library off the project while Configure was
 * open, and the screen kept showing it ticked (owner, 2026-12-14). Every save of the open project
 * fires `StateManager.onProjectChanged`; Configure tells its screen, which asks for its data again
 * (`configure-reload`) once nothing is running there, its own Save included (`ConfigureRoot`).
 */

import { ConfigureProjectWebviewCommand } from './configure.testUtils';
import type { Project } from '@/types/base';
import type { Logger } from '@/types/logger';
import { internals } from '../../../helpers/commandInternals';
import { createMockExtensionContext } from '../../../helpers/extensionContextFake';
import { createMockLogger } from '../../../helpers/loggerFake';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';

type Listener = (project: Project | undefined) => void;
type Handler = (data?: unknown) => Promise<unknown>;

const OURS = createMockProject({ name: 'acme', path: '/projects/acme' });
const OTHER = createMockProject({ name: 'other', path: '/projects/other' });

/** The private members this suite drives, named once. */
interface Seams {
    openForCurrentProject(projectPath?: unknown): Promise<Project | undefined>;
    sendMessage(type: string, data?: unknown): Promise<void>;
    handleSaveConfiguration(data: unknown): Promise<unknown>;
    getInitialData(): Promise<unknown>;
}

let saved: Listener;
let handlers: Map<string, Handler>;
let command: ConfigureProjectWebviewCommand;
let sendSpy: jest.SpyInstance;

beforeEach(async () => {
    const stateManager = createMockStateManager({
        getCurrentProject: jest.fn().mockResolvedValue(OURS),
        onProjectChanged: jest.fn((listener: Listener) => {
            saved = listener;
            return { dispose: jest.fn() };
        }),
    });
    command = new ConfigureProjectWebviewCommand(
        createMockExtensionContext(),
        stateManager,
        createMockLogger() as unknown as Logger
    );
    const seams = command as unknown as Seams;
    sendSpy = jest.spyOn(seams, 'sendMessage').mockResolvedValue(undefined);
    await seams.openForCurrentProject();
    handlers = new Map();
    internals(command).initializeMessageHandlers({
        onStreaming: (type: string, fn: Handler) => handlers.set(type, fn),
    });
});

describe('Configure and a save made elsewhere', () => {
    it("tells its screen when its project is saved, as an agent's tool saves it", () => {
        saved(OURS);

        expect(sendSpy).toHaveBeenCalledWith('projectSaved');
    });

    it('says nothing about another project, or none', () => {
        saved(OTHER);
        saved(undefined);

        expect(sendSpy).not.toHaveBeenCalledWith('projectSaved');
    });

    // Review R1: a save by an agent while the SC's own Save runs cannot be told apart from that
    // Save's, and was dropped with it. The screen reads once its Save has ended, so telling it of
    // both is right: it then shows the agent's change too.
    it('tells its screen of a save made while its own Save runs', async () => {
        jest.spyOn(command as unknown as Seams, 'handleSaveConfiguration').mockImplementation(
            async () => {
                saved(OURS);
                return { success: true };
            }
        );

        await handlers.get('save-configuration')?.({});

        expect(sendSpy).toHaveBeenCalledWith('projectSaved');
    });

    it('answers configure-reload with the screen data read again', async () => {
        const fresh = { project: OURS, componentsData: {} };
        jest.spyOn(command as unknown as Seams, 'getInitialData').mockResolvedValue(fresh);

        await expect(handlers.get('configure-reload')?.()).resolves.toBe(fresh);
    });
});
