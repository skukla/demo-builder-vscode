/**
 * The demo ERP's simulated downtime, said in Demo Builder's words (owner, 2026-12-01).
 *
 * The SC starts a downtime from the ERP's card to show how the integration copes with an ERP that
 * is down. While it runs, the demo ERP answers every route but its own controls with a 503, the
 * code `ERP_MAINTENANCE` and the window's end time (`maintenanceUntil`; the demo-erp repo's
 * `lib/action.js`, its body built by `lib/http.js`). A card action that reaches the ERP in that
 * time (reset, load demo data, the product statuses an assignment changes) says the downtime from
 * that end time, not "the ERP didn't accept it", which read like a fault in a downtime demo, and
 * never in the ERP's own text, which stays for an agent and the log.
 *
 * @module features/app-builder/services/erpDowntime
 */

import type { ImsCallAnswer } from './erpIntegrationClient';
import { PlainError, plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';

/**
 * The downtime in our words, when the answer is the demo ERP's downtime refusal; else undefined.
 *
 * @param answer - the ERP's answer (`callErpApi`)
 * @param name - the ERP's name as the SC knows it; absent, "The ERP"
 * @returns "Nordwind is in downtime until 3:00 PM PST.", the weekday too when it ends on a later
 *   day ("until Tue 9:00 AM PST"), or undefined for any other answer
 */
export function erpDowntimeSentence(answer: ImsCallAnswer, name?: string): PlainText | undefined {
    const body = (answer.body ?? {}) as { errorCode?: unknown; maintenanceUntil?: unknown };
    if (answer.status !== 503 || body.errorCode !== 'ERP_MAINTENANCE') return undefined;
    const until =
        typeof body.maintenanceUntil === 'string' ? new Date(body.maintenanceUntil) : undefined;
    if (!until || Number.isNaN(until.getTime())) return undefined;
    const who = name ? plainName(name) : plain('The ERP');
    // The time is shown as it is, so it goes through the name builder (`translated` is the
    // translators' alone, and eslint refuses it here).
    return plainLine`${who} is in downtime until ${plainName(endOf(until))}.`;
}

/**
 * The end of a downtime on the SC's own clock, its zone named as the ERP's own message names
 * its zone. A window runs up to a day (the demo-erp repo's `lib/maintenance.js`, `MAX_MINUTES`),
 * so one that ends on a later day names the weekday too.
 */
function endOf(until: Date): string {
    const today = until.toDateString() === new Date().toDateString();
    return until.toLocaleString(undefined, {
        ...(today ? {} : { weekday: 'short' }),
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
    });
}

/**
 * The error for an ERP route that refused: the downtime in our words when that is why, else our
 * sentence. The raw words stay the message, for an agent and the log.
 *
 * @param answer - the ERP's refusal (`callErpApi`, not ok)
 * @param what - what answered, for the raw words: "The ERP's import"
 * @param said - our sentence for any other refusal
 * @param name - the ERP's name as the SC knows it
 * @returns the error to throw
 */
export function erpRefusal(
    answer: ImsCallAnswer,
    what: string,
    said: PlainText,
    name?: string,
): PlainError {
    const raw = `${what} answered ${answer.status}: ${answer.detail}`;
    return new PlainError(erpDowntimeSentence(answer, name) ?? said, raw);
}
