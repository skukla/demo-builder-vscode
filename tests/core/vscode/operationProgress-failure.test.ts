/**
 * A modal-hosted run's failure says whether a retry can help (PL-106), read off the handler's own
 * words (`agentDetail`) or what it threw, so the window can offer Retry or Fix with AI.
 */

import { plain } from '@/core/utils/plainText';
import { narrateOutcomeToModal } from '@/core/vscode/operationProgress';
import type { HandlerResponse } from '@/types/handlers';
import { createMockHandlerContext } from '../../helpers/handlerContextTestHelpers';

const ID = 'failure-op';

/** Every progress payload the screen was sent. */
function pushes(send: jest.Mock): Array<Record<string, unknown>> {
    return send.mock.calls
        .filter(([type]) => type === 'operationProgress')
        .map(([, payload]) => payload as Record<string, unknown>);
}

async function runFailing(answer: HandlerResponse): Promise<jest.Mock> {
    const sendMessage = jest.fn().mockResolvedValue(undefined);
    const handler = narrateOutcomeToModal<{ progress?: 'modal' }>(
        async () => answer,
        () => ID
    );
    await handler(createMockHandlerContext({ sendMessage }), { progress: 'modal' });
    return sendMessage;
}

describe('a modal-hosted run that answers with a failure', () => {
    it('says a retry can help when its own words are a network failure', async () => {
        const send = await runFailing({
            success: false,
            error: plain('Adobe could not be reached.'),
            agentDetail: 'fetch failed: ECONNREFUSED',
        });

        expect(pushes(send).at(-1)).toMatchObject({ state: 'failed', retryable: true });
    });

    it('says a retry cannot help when its own words are not transient', async () => {
        const send = await runFailing({
            success: false,
            error: plain('Adobe refused this.'),
            agentDetail: 'The workspace has no Runtime namespace.',
        });

        expect(pushes(send).at(-1)).toMatchObject({ state: 'failed', retryable: false });
    });

    it('says nothing either way when it left no words of its own', async () => {
        const send = await runFailing({ success: false, error: plain('Adobe refused this.') });

        expect(pushes(send).at(-1)).not.toHaveProperty('retryable');
    });
});
