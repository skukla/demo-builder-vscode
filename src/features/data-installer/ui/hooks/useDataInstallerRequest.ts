/**
 * One request to a Data Installer handler, with the response envelope unwrapped.
 *
 * **The envelope is the whole point.** A handler that RETURNS
 * `{success:false, error, code}` does not reject: the communication manager puts
 * the entire `HandlerResponse` in the response payload
 * (`core/communication/webviewCommunicationManager.ts`), and
 * `webviewClient.request` rejects only when a handler THROWS
 * (`core/ui/utils/WebviewClient.ts`). So `useVSCodeRequest` resolves with the
 * envelope and leaves its `error` null — every refusal from
 * `resolveDataInstallerAccess` (not configured, signed out, no token) arrives
 * looking exactly like a success.
 *
 * The connectivity line this replaced read `data.reachable` straight off that
 * envelope, so it printed "Connected to the Data Installer service" for a signed-out
 * user. This hook is where that class of bug is closed for the whole feature: both
 * failure shapes — a thrown transport error and a returned refusal — come out as
 * one `failure`, and `value` is the handler's `data` or nothing.
 *
 * Wraps the shared `useVSCodeRequest` rather than calling `webviewClient` directly;
 * the loading/error/data state machine is that hook's job, not this one's.
 *
 * @module features/data-installer/ui/hooks/useDataInstallerRequest
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { plainFailure } from '../../plainFailure';
import { useVSCodeRequest } from '@/core/ui/hooks/useVSCodeRequest';
import { retryOf } from '@/core/utils/fixWithAi';
import { plain, type PlainText } from '@/core/utils/plainText';
import type { HandlerResponse } from '@/types/handlers';

/** A refusal or a transport failure, flattened into one shape. */
export interface DataInstallerFailure {
    /** Message to show, in plain words (walk F221): handler-authored where there is one, via `plainFailure`. */
    message: PlainText;
    /** `ErrorCode` the guard set, when the failure came back as an envelope. */
    code?: string;
    /**
     * No answer came back: the request itself threw (the webview gave up waiting, or the
     * handler threw). The message is then transport text, not words for the SC, and the work
     * may still have finished on the extension's side.
     */
    unanswered?: true;
    /** The setting the message sends the SC to, which the failure offers to open (`open-setting`). */
    setting?: string;
    /** Whether a retry can help, when the handler said (read off the raw words, PL-106). */
    retryable?: boolean;
    /** Loads started while this failure showed, all failed: after two, Fix with AI. Absent at none. */
    retries?: number;
}

export interface DataInstallerRequest<T> {
    /**
     * True once ANY outcome has arrived (success or failure). Needed by callers
     * whose handler returns no data on success — `value` stays null there, so
     * "did it finish" and "did it fail" are otherwise indistinguishable from
     * "never ran".
     */
    settled: boolean;
    /** Send the request. Never rejects — a failure lands in `failure`. */
    load: (payload?: unknown) => void;
    /** True while a request is in flight. */
    loading: boolean;
    /** The handler's `data`, or null when the last attempt did not succeed. */
    value: T | null;
    /** The reason the last attempt did not succeed, or null. */
    failure: DataInstallerFailure | null;
    /**
     * The `data` a refusal came back with, or null: a copy that stored nothing still says why for
     * each data type (DI-29). Partial, because most refusals carry none of it.
     */
    refused: Partial<T> | null;
}

/** Fallback wording for a refusal that arrived with no message of its own. */
const UNSTATED_FAILURE = plain('The Data Installer request did not succeed.');

export function useDataInstallerRequest<T>(
    type: string,
    options: { timeout?: number } = {},
): DataInstallerRequest<T> {
    const { execute, loading, error, data } = useVSCodeRequest<HandlerResponse>(type, options);
    // A load that repeats the failed request while its failure shows is a retry of it; a load of
    // anything else (another pack opened) and a success start the count again.
    const [retries, setRetries] = useState(0);
    const failing = useRef(false);
    const lastPayload = useRef<string | undefined>(undefined);
    failing.current = error !== null || data?.success === false;
    useEffect(() => {
        if (data?.success === true && error === null) setRetries(0);
    }, [data, error]);

    const load = useCallback(
        (payload?: unknown): void => {
            const asked = JSON.stringify(payload ?? null);
            const again = asked === lastPayload.current; // read now: the update below runs later
            if (failing.current) setRetries((count) => (again ? count + 1 : 0));
            lastPayload.current = asked;
            // `execute` rethrows so callers can await it; nothing awaits it here,
            // and an unhandled rejection in a webview is a console error the user
            // sees instead of the state we already keep.
            void execute(payload).catch(() => undefined);
        },
        [execute],
    );

    const failure = useMemo((): DataInstallerFailure | null => {
        const counted = retries > 0 ? { retries } : {};
        if (error) {
            // No handler answered, so the thrown words are read here: a timeout is worth a retry.
            return { message: plainFailure(error), unanswered: true, ...retryOf(error), ...counted };
        }
        if (data && data.success === false) {
            return {
                // The handler's answer is already plain (`HandlerResponse.error`): kept word for word.
                message: data.error ?? UNSTATED_FAILURE,
                ...(typeof data.code === 'string' ? { code: data.code } : {}),
                ...(typeof data.setting === 'string' ? { setting: data.setting } : {}),
                ...(typeof data.retryable === 'boolean' ? { retryable: data.retryable } : {}),
                ...counted,
            };
        }
        return null;
    }, [error, data, retries]);

    const value = useMemo(
        (): T | null => (data?.success ? ((data.data ?? null) as T | null) : null),
        [data],
    );

    const refused = useMemo(
        // `data` outlives a later attempt that threw, so an error means it is not this attempt's.
        (): Partial<T> | null => (!error && data?.success === false ? ((data.data ?? null) as Partial<T> | null) : null),
        [error, data],
    );

    return { load, loading, value, failure, refused, settled: data !== null || error !== null };
}
