/**
 * The engine's read access to the project's store, as "What installing again would change",
 * "Save store changes" and the save's pick list all open it (step 05, step 14): the project's own
 * signed Commerce client, pointed where a pack was installed (its record's target), else at the
 * project's website and store view.
 *
 * @module features/data-installer/services/demoBuilderEngine/storeAccess
 */

import { knownFailure } from '../../plainFailure';
import { type InstallRecord, type InstallRecorder, type RecordFiles, nodeRecordFiles, openInstallRecord } from './installRecord';
import { type TargetCodes, resolveEngineTarget, sessionFor } from './installTarget';
import type { KindContext } from './kindContext';
import type { FindLayer } from './layerStep';
import { packRootOf, readStoreRoot } from './packRoot';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain, PlainError, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { NO_TARGET } from '@/features/data-installer/installTarget';
import type { CommerceGet, CommerceSend } from '@/types/commerceWire';
import type { DatapackId, DatapackStoreName } from '@/types/datapack';

/** What every action on the store needs: the project's store, where its packs are read, and its path. */
export interface StoreChangesDeps {
    /** The project's signed Commerce access, or why there is none. */
    commerce: () => Promise<{ get: CommerceGet; send: CommerceSend } | { refusal: string }>;
    /** The pack's rows by kind, from the store that holds it. */
    readPack: (id: DatapackId, source: DatapackStoreName) => Promise<Record<string, unknown>>;
    /** What the pack is called and says, for the new version's catalog entry. */
    describe: (id: DatapackId) => Promise<{ displayName: string; description?: string }>;
    projectPath: string;
    /** The website and store view the project installs into. */
    target: TargetCodes | undefined;
    /** The Commerce instance, for a record Create writes (`deriveImportInstance`). */
    instance?: string;
    log: (line: string) => void;
    files?: RecordFiles;
    now?: () => Date;
    /** The pack's settings layer from the library, with Demo Builder's engine (step 09). */
    findLayer?: FindLayer;
}

/** A save or preview that cannot go ahead, in words an SC can act on. */
export class StoreChangesError extends PlainError {
    constructor(said: PlainText, raw?: string) {
        super(said, raw);
        this.name = 'StoreChangesError';
    }
}

const STORE_STEM = plain("Demo Builder couldn't open this project's Commerce store");
const SIGN_IN_FIRST = plain('Sign in to Adobe, then try again.');

/** What a refusal to open the store says, when it is known: no sign-in, or a cause the translator knows. */
function storeCause(refusal: unknown): PlainText | undefined {
    if (typeof refusal === 'string' && /sign-in (is )?required/iu.test(refusal)) return SIGN_IN_FIRST;
    return knownFailure(refusal);
}

/**
 * Why the project's Commerce store could not be opened, in our words (PL-124 slice 5). The refusal
 * comes from the signed client (`commerceClientForProject`) in words written for agents ("Check
 * get_auth_status…"), so it is kept for agents and the log (an error's message, an `agentDetail`),
 * never the screen's.
 */
export function storeRefused(refusal: string): PlainText {
    return failureSentence(STORE_STEM, refusal, storeCause);
}

/** A pack as the SC's sentences name it: `bodea@main`. */
export const labelPack = (pack: DatapackId): string => `${pack.name}@${pack.version}`;

const readsOnly = async (): Promise<never> => {
    throw new Error('Reading the store records nothing.');
};

/** The recorder of a read with no pack: it lists nothing and refuses to record. */
const NOTHING_RECORDED: InstallRecorder = {
    created: [],
    pending: [],
    has: () => false,
    byKey: () => undefined,
    record: readsOnly,
    update: readsOnly,
    drop: readsOnly,
    setRootStep: readsOnly,
    markPending: readsOnly,
    confirm: readsOnly,
    forgetPending: readsOnly,
    keep: readsOnly,
};

/**
 * The engine's read access to the project's store, pointed where the pack was installed: the
 * record's target, else (a record made before it was kept, or none) the project's (rule 3).
 *
 * @param pack - the pack whose record it reads by; none for a store Demo Builder did not fill
 */
export async function openStore(deps: StoreChangesDeps, pack: DatapackId | undefined, record: InstallRecord | undefined, categories?: unknown): Promise<KindContext> {
    const codes = record?.target ?? deps.target;
    if (!codes) throw new StoreChangesError(NO_TARGET);
    const commerce = await deps.commerce();
    if ('refusal' in commerce) throw new StoreChangesError(storeRefused(commerce.refusal), commerce.refusal);
    const target = await resolveEngineTarget(commerce.get, codes);
    // Opened to read what it lists; no action records anything through it.
    const recorder = pack ? await openInstallRecord(deps.files ?? nodeRecordFiles, deps.projectPath, pack, () => (deps.now ?? (() => new Date()))().toISOString()) : NOTHING_RECORDED;
    const session = sessionFor(target);
    // Step 12: where a pack's own root goes is decided as the install decides it.
    if (packRootOf(categories)) session.storeRoot = await readStoreRoot(commerce.get, codes);
    return { ...commerce, recorder, session, log: deps.log };
}

/**
 * The installed version's own rows: from the store named, else the library, else the Data
 * Installer. A save that cannot read them stops, rather than save a version missing the pack's
 * products the store already had.
 */
export async function readInstalled(
    deps: StoreChangesDeps,
    target: { pack: DatapackId; source?: DatapackStoreName },
): Promise<{ rows: Record<string, unknown>; source: DatapackStoreName }> {
    const stores: DatapackStoreName[] = target.source ? [target.source] : ['library', 'installer'];
    for (const source of stores) {
        try {
            return { rows: await deps.readPack(target.pack, source), source };
        } catch (error) {
            deps.log(`could not read ${labelPack(target.pack)} from the ${source}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    throw new StoreChangesError(
        plainLine`${plainName(labelPack(target.pack))} cannot be read from the library or the Data Installer, so the products it holds that Commerce already had cannot be saved with it. Nothing was saved.`,
    );
}
