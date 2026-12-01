/**
 * PL-124 slice 2e part 2's proof for the AI tools: the one failure sentence of theirs a person reads
 * that used to carry raw text, the agent operation's failure toast, now says ours.
 *
 * Driven here: the agent-operation notifier (the progress card the in-extension MCP server wraps
 * around every mutating tool call) with a run that throws. A PlainError's sentence reaches the toast
 * word for word, after "failed:"; a plain Error's words (a library's, a server's) do not reach it at
 * all, and the toast says only that the operation failed. Both reach the log.
 *
 * Everything else the AI tools and the MCP server answer reaches only an agent, and stays unmarked
 * until slice 3. Which sites are marked at all is guarded site by site by
 * `tests/sop/own-sentences.test.ts`.
 */

const mockShowWarningMessage = jest.fn();

// Own vscode mock: the notifier draws a progress card and a toast. The card runs its task at once,
// and the toast is recorded for the assertions.
jest.mock(
    'vscode',
    () => ({
        window: {
            withProgress: async (_opts: unknown, task: (p: { report: () => void }) => Promise<unknown>) =>
                task({ report: () => undefined }),
            setStatusBarMessage: jest.fn(),
            showWarningMessage: (...a: unknown[]) => mockShowWarningMessage(...a),
        },
        ProgressLocation: { Notification: 15 },
    }),
    { virtual: true },
);

// No project open: the card's title is the tool's narration alone.
jest.mock('@/core/di/serviceLocator', () => ({
    ServiceLocator: { getStateManager: () => null },
}));

import { createAgentOperationNotifier } from '@/features/ai/server/agentOperationNotifier';
import { createMockLogger } from '../../helpers/loggerFake';
import { PlainError, plain } from '@/core/utils/plainText';

/** Raw text the toast must not show: a server's own words. */
const RAW = 'admin.hlx.page answered 502 for /live/acme/shop/main/*: upstream connect error';

function failRun(error: Error): Promise<unknown> {
    const logger = createMockLogger();
    const notifier = createAgentOperationNotifier(logger);
    loggers.push(logger);
    return notifier('republish', async () => {
        throw error;
    }).catch(() => undefined);
}

const loggers: ReturnType<typeof createMockLogger>[] = [];

function warned(): string[] {
    return loggers.flatMap((l) => l.warn.mock.calls.map(([line]) => String(line)));
}

function toast(): string {
    return String(mockShowWarningMessage.mock.calls[0]?.[0]);
}

beforeEach(() => {
    jest.clearAllMocks();
    loggers.length = 0;
});

describe('an agent operation that throws says it in our words (PL-124 2e)', () => {
    it("shows a PlainError's sentence word for word, and logs the raw words behind it", async () => {
        const said = plain("Couldn't publish the storefront.");

        await failRun(new PlainError(said, RAW));

        expect(toast()).toBe(`Agent: Republishing the storefront failed: ${said}`);
        expect(warned().some((line) => line.includes(RAW))).toBe(true);
    });

    it("CONTROL: a plain Error's words never reach the toast, only the log", async () => {
        await failRun(new Error(RAW));

        expect(toast()).toBe('Agent: Republishing the storefront failed.');
        expect(toast()).not.toContain('502');
        expect(warned().some((line) => line.includes(RAW))).toBe(true);
    });
});
