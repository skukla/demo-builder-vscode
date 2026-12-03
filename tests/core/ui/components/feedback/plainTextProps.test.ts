/**
 * The three shared feedback components draw failure text only from plain words (PL-124 slice 4):
 * `ResultBody`'s outcome, `StatusDisplay`'s message and details, `InlineNotice`'s title. Proven by
 * the type checker, which reads this file in `npm run typecheck:tests`: each `@ts-expect-error`
 * fails the build the day its prop takes raw text again.
 */

import type { InlineNoticeProps } from '@/core/ui/components/feedback/InlineNotice';
import type { ResultBodyProps } from '@/core/ui/components/feedback/ResultBody';
import type { StatusDisplayProps } from '@/core/ui/components/feedback/StatusDisplay';
import { plain, plainFailure } from '@/core/utils/plainText';

const RAW = 'ECONNRESET at socket.read';

describe('the shared feedback components take plain words only', () => {
    it('accepts plain words in every failure field', () => {
        const result: ResultBodyProps = { outcome: plain('Installed') };
        const status: StatusDisplayProps = {
            variant: 'error',
            message: plain("Couldn't connect."),
            details: [plainFailure(RAW)],
        };
        const notice: InlineNoticeProps = { title: plain('Wrong Adobe Organization') };
        expect([result.outcome, status.message, status.details?.[0], notice.title]).toEqual([
            'Installed',
            "Couldn't connect.",
            'No answer came in time.',
            'Wrong Adobe Organization',
        ]);
    });

    it('refuses raw text in each of them', () => {
        // @ts-expect-error a raw string is not an outcome
        const result: ResultBodyProps = { outcome: RAW };
        // @ts-expect-error nor a status message
        const message: StatusDisplayProps = { variant: 'error', message: RAW };
        // @ts-expect-error nor a status detail line
        const details: StatusDisplayProps = { variant: 'error', details: [RAW] };
        // @ts-expect-error nor a notice title
        const notice: InlineNoticeProps = { title: RAW };
        expect([result, message, details, notice]).toHaveLength(4);
    });
});
