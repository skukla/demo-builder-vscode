/**
 * What one install or removal is asked to do, as every surface builds it: the Data Installer
 * screen, the wizard's creation step, project reset and the agent tools. Demo Builder's engine
 * (`demoBuilderEngine/engine.ts`) takes it.
 *
 * These shapes lived beside the Data Installer service's write client until the service's
 * engine was deleted on 2026-11-06 (DI-12); the client went with it and the shapes stayed.
 *
 * @module features/data-installer/services/importRequest
 */

import type { DatapackId, DatapackStoreName } from '@/types/datapack';

/** One thing of the SC's a container holds, so the container is kept: its kind as a record names it, and its id (a product's SKU). */
export interface HeldBy {
    kind: string;
    id: string;
}

/** Everything one import needs. */
export interface ImportRequest {
    id: DatapackId;
    /** Opaque, user-supplied. Never derived, never reformatted. */
    commerceInstance: string;
    /** Explicit types: an install writes these and what they need, and nothing else. */
    dataTypes: string[];
    /**
     * Where the pack lands: the website and the store view. Absent, the engine refuses the
     * install (it never guesses a scope); callers fill it from the project when the user named none.
     */
    target?: ImportTarget;
    /**
     * Which store holds the pack: the Data Installer's catalog (absent) or Demo Builder's
     * datapack store. Either way Demo Builder's own copy is read first (`readPackItems`).
     */
    source?: DatapackStoreName;
    /**
     * The pack the demo uses, when this import replaces it (walk F97): Demo Builder's engine removes
     * it by its install record first, and installs nothing when that removal fails.
     */
    replaces?: DatapackId;
    /**
     * With `replaces`: the demo's pack is another version of `id`, though its changes were just saved as a
     * new datapack, whose name `replaces` then has. Without it the names say (`NextDatapack`).
     */
    sameDatapack?: true;
    /**
     * Update only (step-07 U1): the version the demo has installed, of which `id` is a newer version.
     * Its install record is carried over to `id` first, so the install writes only what the newer
     * version changed and keeps what the SC edited since (the record's fingerprints). Without it a
     * newer version installs as a first install, writing none of its changes over rows already there.
     */
    updates?: DatapackId;
    /**
     * A removal only, Demo Builder's engine only: what a clearing deletes right after it (Clear Demo
     * Data and Clear Commerce Instance; step-06 C3 re-review, DI-24). What holds only those counts as
     * going (`decideRemovals`).
     */
    alsoLeaving?: AlsoLeaving;
    /**
     * A removal only, Demo Builder's engine only: the datapack installed right after it, when the caller
     * installs one itself (an Edit). An import that replaces the demo's pack says this by `replaces`.
     */
    next?: NextDatapack;
    /**
     * An uninstall only (a removal, or the one an import does first): what the SC was shown by name and agreed
     * to lose, since it keeps part of the datapack in the store (DI-40, `removalHolders.ts`). Absent, it stays.
     */
    agreed?: readonly HeldBy[];
    /** Clear Commerce Instance's removal only: it finishes what earlier datapacks left on these websites and no others. */
    leftoversOn?: readonly string[];
}

/**
 * The datapack a removal makes room for, and where it goes. Another version of the one removed leaves
 * its shared catalogs alone and takes on what stays (`removeRecordedPack`; owner, 2026-12-04).
 */
export interface NextDatapack {
    pack: DatapackId;
    target?: ImportTarget;
    /** It is another version of the one the demo had, whatever name a save just gave the one removed. */
    sameDatapack?: true;
}

/** The same datapack in the same version. */
export const isSamePack = (a: DatapackId, b: DatapackId): boolean => a.name === b.name && a.version === b.version;

/** Whether the datapack installed next is another version of this one: what stays is its own then (owner, 2026-12-04). */
export const takesOnWhatStays = (pack: DatapackId, next: NextDatapack | undefined): boolean =>
    next !== undefined && (next.sameDatapack === true || next.pack.name === pack.name);

/**
 * What a clearing deletes right after the datapack's removal, by kind, as its plan lists it
 * (`alsoLeavingOf` in `wipePlan.ts`, the one place it is built). A container the datapack made that
 * holds only these and what the removal takes is not kept, since the clearing deletes them anyway:
 * kept, it would stay on the record, and the clearing leaves alone whatever a record lists (DI-24).
 * Each id is the one Commerce gives it, as an install record keeps it; products are by SKU.
 */
export interface AlsoLeaving {
    skus?: readonly string[];
    customers?: readonly string[];
    companies?: readonly string[];
    sharedCatalogs?: readonly string[];
    customerGroups?: readonly string[];
    categories?: readonly string[];
    cartRules?: readonly string[];
    /** Only an uninstall the SC agreed to (DI-40): Commerce deletes a rule's coupons with it. */
    coupons?: readonly string[];
}

/**
 * The website and store view an import runs against. They must already exist in Commerce:
 * `websites` is not an importable data type, so nothing here creates them.
 */
export interface ImportTarget {
    websiteCode: string;
    storeCode: string;
}

/** Whether the project's credentials actually reach its instance. */
export interface CredentialCheck {
    usable: boolean;
    /** Why not, in words, when they do not. */
    reason?: string;
}
