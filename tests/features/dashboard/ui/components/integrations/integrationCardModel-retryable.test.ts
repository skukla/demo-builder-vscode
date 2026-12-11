/**
 * integrationCardModel — a failed card offers Retry only while deploying again can help (PL-139).
 *
 * The deploy records `retryable` beside its plain reason, read off the raw words before they were
 * made plain. `false` puts Fix with AI where Retry was, on every card kind; unknown keeps Retry;
 * newer code keeps Update, which fetches it and so can help where a plain retry cannot.
 */

import { plain } from '@/core/utils/plainText';
import {
    deriveIntegrationCard,
    deriveMeshCard,
    deriveSystemCard,
    display,
    integration,
    meshEntry,
    type IdentifiedAppBuilderComponent,
} from './integrationCardModel.testUtils';

const REFUSED = plain('Adobe refused the deploy.');

function erp(over: Partial<IdentifiedAppBuilderComponent> = {}): IdentifiedAppBuilderComponent {
    return {
        id: 'demo-erp',
        kind: 'system',
        status: 'error',
        name: 'Nordwind ERP',
        source: { owner: 'skukla', repo: 'demo-erp' },
        ...over,
    };
}

describe('a failed integration card', () => {
    it('leads with Fix with AI, not Retry, when a retry cannot help', () => {
        const card = deriveIntegrationCard(
            integration({ status: 'error', error: REFUSED, retryable: false })
        );

        expect(card.menuActions[0]).toBe('fix-with-ai');
        expect(card.menuActions).not.toContain('retry');
    });

    it('carries its recorded reason for the AI', () => {
        const card = deriveIntegrationCard(
            integration({ status: 'error', error: REFUSED, retryable: false })
        );

        expect(card.failure).toBe(REFUSED);
    });

    it.each([
        ['a retry can help', true],
        ['the failure did not say', undefined],
    ])('keeps Retry when %s', (_when, retryable) => {
        const card = deriveIntegrationCard(
            integration({ status: 'error', error: REFUSED, retryable })
        );

        expect(card.menuActions[0]).toBe('retry');
    });

    it('keeps Update when newer code is recorded, whatever the failure says', () => {
        const card = deriveIntegrationCard(
            integration({
                status: 'error',
                error: REFUSED,
                retryable: false,
                updateAvailable: { commit: 'abc123', checkedAt: '2026-09-17T00:00:00Z' },
            })
        );

        expect(card.menuActions[0]).toBe('update');
    });

    it('CONTROL: a deployed card carries no failure, whatever an old record says', () => {
        const card = deriveIntegrationCard(
            integration({ status: 'deployed', error: REFUSED, retryable: false })
        );

        expect(card.failure).toBeUndefined();
        expect(card.menuActions).not.toContain('fix-with-ai');
    });
});

describe('a failed system card', () => {
    it('leads with Fix with AI when a retry cannot help, and Retry when it can', () => {
        expect(
            deriveSystemCard(erp({ error: REFUSED, retryable: false }), undefined, undefined, [])
                .menuActions
        ).toStrictEqual(['fix-with-ai', 'remove']);
        expect(
            deriveSystemCard(erp({ error: REFUSED, retryable: true }), undefined, undefined, [])
                .menuActions
        ).toStrictEqual(['retry', 'remove']);
    });
});

describe('a failed mesh card', () => {
    it('leads with Fix with AI when a retry cannot help, carrying the reason', () => {
        const model = deriveMeshCard(
            display({ color: 'red', text: 'Deployment failed' }),
            'error',
            meshEntry({ status: 'error', error: REFUSED, retryable: false }),
            false
        );

        expect(model.menuActions[0]).toBe('fix-with-ai');
        expect(model.failure).toBe(REFUSED);
    });
});
