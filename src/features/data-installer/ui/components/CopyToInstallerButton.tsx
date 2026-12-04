/**
 * "Copy to the Data Installer" — put a library pack in the Data Installer's catalog.
 *
 * Shown on a library pack while the Data Installer is on (`PackActions`), beside Import: it puts
 * the pack where other teams can install it, and is not needed to install it here, since Demo
 * Builder installs a library pack where it is (owner, 2026-11-06). The copy writes into the
 * catalog other teams share and the extension cannot remove it again, so the button says so
 * before it is pressed, and the press is the confirmation (the handler also wants the pack name
 * back, which this sends).
 *
 * @module features/data-installer/ui/components/CopyToInstallerButton
 */

import { Button } from '@adobe/react-spectrum';
import React, { useCallback } from 'react';
import { storeRefusal } from '../../plainFailure';
import { dataTypeLabel } from '../dataTypeLabel';
import { useDataInstallerRequest } from '../hooks/useDataInstallerRequest';
import { plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { DatapackId } from '@/types/datapack';

/** What `copy-library-datapack-to-installer` did. */
interface CopyOutcome {
    stored: string[];
    /** `reason` in the store's words (the log's); `shown` when Demo Builder says why plainly. */
    failed: Array<{ dataType: string; reason: string; shown?: PlainText }>;
}

/** Why one type was not copied, in plain words: never the store's own (`storeRefusal`). */
const notCopied = (f: CopyOutcome['failed'][number]): PlainText =>
    plainLine`${plainName(dataTypeLabel(f.dataType))}: ${storeRefusal(f, 'installer')}`;

export interface CopyToInstallerButtonProps {
    id: DatapackId;
}

export function CopyToInstallerButton({ id }: CopyToInstallerButtonProps): React.JSX.Element {
    const copy = useDataInstallerRequest<CopyOutcome>('copy-library-datapack-to-installer');
    const run = copy.load;
    const start = useCallback((): void => {
        run({ datapackName: id.name, version: id.version, confirmName: id.name });
    }, [run, id.name, id.version]);

    if (copy.value) {
        return <CopyResult outcome={copy.value} />;
    }
    return (
        <div className="datapack-save-file">
            <p className="datapack-export-note">
                Other teams will see {id.name} in the Data Installer&apos;s catalog, and it cannot
                be removed from here.
            </p>
            {/* Spectrum's busy button, not a "-ing" label (owner, 2026-10-31). */}
            <Button variant="secondary" onPress={start} isPending={copy.loading}>
                Copy to the Data Installer
            </Button>
            {copy.failure ? (
                <p className="dialog-problem text-negative">
                    {/* When no data type landed, each one's reason, as after a partial copy (DI-29). */}
                    It was not copied: {[copy.failure.message, ...(copy.refused?.failed ?? []).map(notCopied)].join(' ')}
                </p>
            ) : null}
        </div>
    );
}

/** That everything landed; otherwise which types did not, and why. */
function CopyResult({ outcome }: { outcome: CopyOutcome }): React.JSX.Element {
    if (outcome.failed.length > 0) {
        return (
            <div className="datapack-save-file">
                <p className="datapack-export-note">
                    Copied {outcome.stored.length} of{' '}
                    {outcome.stored.length + outcome.failed.length} data types. Not copied:{' '}
                    {outcome.failed.map(notCopied).join(' ')}
                </p>
            </div>
        );
    }
    return (
        <div className="datapack-save-file">
            <p className="datapack-export-note">Copied into the Data Installer.</p>
        </div>
    );
}
