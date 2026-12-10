/**
 * erpDowntime: the demo ERP's simulated downtime said in our words, from its end time.
 *
 * The answer shape is the demo ERP's own: a 503 whose body is `{ status: 'ERROR', errorCode:
 * 'ERP_MAINTENANCE', errorMessage, maintenanceUntil }` (the demo-erp repo's `lib/action.js`, its
 * body built by `lib/http.js`, read 2026-12-01).
 */

import { plain } from '@/core/utils/plainText';
import { erpDowntimeSentence, erpRefusal } from '@/features/app-builder/services/erpDowntime';
import type { ImsCallAnswer } from '@/features/app-builder/services/erpIntegrationClient';
import { toText } from '../../../helpers/toText';

/** An end at :17 past, so a minute before it is the same day in every zone. */
const UNTIL = '2026-10-02T15:17:00.000Z';
const ERP_TEXT = 'Nordwind is in maintenance until 15:17 UTC.';
/** "<name> is in downtime until [Fri ]3:17 PM UTC." in the machine's own clock, a zone named. */
const DOWNTIME = (name: string) =>
    new RegExp(`^${name} is in downtime until (\\D+ )?\\d{1,2}[:.]\\d{2}\\D*\\S+\\.$`);
const MINUTE = 60_000;
const WEEKDAY = new Date(UNTIL).toLocaleDateString(undefined, { weekday: 'short' });

/** The clock a minute before the end (the same day), or nearly a day before (the day before). */
function clockAt(msBeforeEnd: number): void {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(UNTIL).getTime() - msBeforeEnd);
}

afterEach(() => jest.useRealTimers());

function answer(status: number, body: Record<string, unknown>): ImsCallAnswer {
    return { ok: false, status, body, detail: toText(body.errorMessage ?? '') };
}

const DOWN = answer(503, {
    status: 'ERROR',
    errorCode: 'ERP_MAINTENANCE',
    errorMessage: ERP_TEXT,
    maintenanceUntil: UNTIL,
});

describe('erpDowntimeSentence', () => {
    it("says the downtime from its end time, a zone named, never in the ERP's own text", () => {
        clockAt(MINUTE);
        const said = erpDowntimeSentence(DOWN, 'Nordwind');

        expect(said).toMatch(DOWNTIME('Nordwind'));
        expect(said).not.toContain('maintenance');
        expect(said).not.toContain(WEEKDAY);
        const zone = new Date(UNTIL)
            .toLocaleTimeString(undefined, { timeZoneName: 'short' })
            .split(' ')
            .pop();
        expect(said).toContain(` ${zone}.`);
    });

    // A window runs up to a day (the demo-erp repo's `lib/maintenance.js`), so a time alone
    // could point at the wrong day.
    it('names the weekday when the downtime ends on a later day', () => {
        clockAt(24 * 60 * MINUTE - MINUTE);

        expect(erpDowntimeSentence(DOWN, 'Nordwind')).toMatch(
            new RegExp(`^Nordwind is in downtime until ${WEEKDAY}\\b`)
        );
    });

    it('names "The ERP" when no name is given', () => {
        expect(erpDowntimeSentence(DOWN)).toMatch(DOWNTIME('The ERP'));
    });

    it('CONTROL: another refusal, or a downtime with no readable end, is not the downtime', () => {
        expect(
            erpDowntimeSentence(answer(503, { errorCode: 'SCREEN_KEY_UNSET' }), 'Nordwind')
        ).toBeUndefined();
        expect(
            erpDowntimeSentence(
                answer(500, { errorCode: 'ERP_MAINTENANCE', maintenanceUntil: UNTIL })
            )
        ).toBeUndefined();
        expect(
            erpDowntimeSentence(
                answer(503, { errorCode: 'ERP_MAINTENANCE', maintenanceUntil: 'soon' })
            )
        ).toBeUndefined();
        expect(erpDowntimeSentence(answer(503, { errorCode: 'ERP_MAINTENANCE' }))).toBeUndefined();
    });
});

describe('erpRefusal', () => {
    it("is the downtime in our words, the ERP's own as the message", () => {
        const error = erpRefusal(
            DOWN,
            "Nordwind's wipe",
            plain("Couldn't wipe Nordwind."),
            'Nordwind'
        );

        expect(error.plain).toMatch(DOWNTIME('Nordwind'));
        expect(error.message).toBe(`Nordwind's wipe answered 503: ${ERP_TEXT}`);
    });

    it('CONTROL: is our sentence for any other refusal, the raw words as the message', () => {
        const other = answer(409, { errorMessage: 'order already confirmed' });

        const said = erpRefusal(other, 'The ERP', plain("The ERP didn't take it."));

        expect(said.plain).toBe("The ERP didn't take it.");
        expect(said.message).toBe('The ERP answered 409: order already confirmed');
    });
});
