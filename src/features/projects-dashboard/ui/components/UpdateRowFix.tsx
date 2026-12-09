/**
 * The button on an update that did not apply, once the run has ended (owner, 2026-11-19): fixed in
 * place, as the Prerequisites step puts Install beside a missing tool, in the same compact button.
 * Retry runs that update again in the window, for a failure a retry can help (nothing answered, a
 * busy server); once retrying has not helped, or straight away for any other failure (owner,
 * 2026-11-19), it is Fix with AI (`failedButtonLabel`), which opens the SC's AI on it; then Check Again, as
 * Prerequisites' Recheck, asks whether it is still waiting.
 *
 * An update whose local copy was left as it is because files there were changed offers Replace
 * Changed Files in the same place (EDS-130). The extension asks first, naming the files.
 *
 * @module features/projects-dashboard/ui/components/UpdateRowFix
 */

import { Button } from '@adobe/react-spectrum';
import React from 'react';
import type { RowFix, RowFixControls } from '../hooks/useUpdatesModal';
import { FIX_WITH_AI, failedButtonLabel } from '@/core/utils/fixWithAi';
import type { UpdateRowStatus } from '@/types/pendingUpdates';

const CHECK_AGAIN = 'Check Again';
const NO_FIX: RowFix = { retries: 0, withAi: false, checking: false };

/** What the row says in place of why it failed, while the SC's AI has it. */
export const AI_HAS_IT = 'Your AI assistant is working on it.';

/** The row's fix so far. */
export function fixOf(controls: RowFixControls, id: string): RowFix {
    return controls.fixes[id] ?? NO_FIX;
}

/** Replace Changed Files, offered under an update whose local copy has changed files. */
export interface ReplaceOffer {
    /** The project, as its panel is keyed. */
    projectPath: string;
    /** How many files were changed: the label says file or files. */
    count: number;
    controls: RowFixControls;
}

/**
 * The button at a row's right once the run has ended: a failed update's fix, else Replace Changed
 * Files when the local copy offers it, else none.
 */
export function rowActionOf(
    id: string,
    own: UpdateRowStatus | undefined,
    fixable: RowFixControls | undefined,
    replace: ReplaceOffer | undefined,
): React.ReactNode {
    if (fixable) return <UpdateRowFix id={id} controls={fixable} retryable={own?.retryable === true} />;
    return replace ? <ReplaceChangedFiles {...replace} /> : undefined;
}

/** Replace Changed Files: asks first in VS Code, naming the files, then refreshes the copy. */
function ReplaceChangedFiles({ projectPath, count, controls }: ReplaceOffer): React.ReactElement {
    return (
        <Button
            variant="secondary"
            onPress={() => controls.replaceLocalChanges(projectPath)}
            isPending={controls.replacing.has(projectPath)}
            UNSAFE_className="btn-compact min-w-100"
        >
            {count === 1 ? 'Replace Changed File' : 'Replace Changed Files'}
        </Button>
    );
}

/** The one button: Retry, Fix with AI, or Check Again. */
export function UpdateRowFix({
    id,
    controls,
    retryable,
}: {
    id: string;
    controls: RowFixControls;
    /** Whether a retry can help this failure; a failure it cannot help offers Fix with AI at once. */
    retryable: boolean;
}): React.ReactElement {
    const fix = fixOf(controls, id);
    const label = fix.withAi ? CHECK_AGAIN : failedButtonLabel(fix.retries, retryable);
    const onPress = (): void => {
        if (fix.withAi) controls.checkAgain(id);
        else if (label === FIX_WITH_AI) controls.fixWithAi(id);
        else controls.retry(id);
    };
    return (
        <Button
            variant="secondary"
            onPress={onPress}
            isPending={fix.checking}
            UNSAFE_className="btn-compact min-w-100"
        >
            {label}
        </Button>
    );
}
