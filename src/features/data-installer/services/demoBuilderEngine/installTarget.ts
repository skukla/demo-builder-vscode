/**
 * Where a pack lands: the website and store view the project chose, as this store's ids, and
 * the root category that store view's store shows (DI-5).
 *
 * The codes come from the project's Business Structure step (`resolveInstallTarget`, the pair
 * the service's own engine sent too, before it was deleted). The ids are read from the store as it is now, through the same
 * `storeScopeOf` the ERP's "Assign products" scopes itself with, so the two can never disagree
 * about which catalog is the project's. The service took the codes and looked the ids up
 * itself (catalog spec §0, "Store scoping").
 *
 * @module features/data-installer/services/demoBuilderEngine/installTarget
 */

import type { TargetCodes } from './installRecord';
import { type CatalogSession, newCatalogSession } from './kindContext';
import { PlainError, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { storeScopeOf } from '@/features/app-builder/services/erpAssignSelection';
import type { CommerceGet } from '@/types/commerceWire';

/** The project's chosen website and store view, by code (the install record keeps the same). */
export type { TargetCodes };

/** The same, as this store's ids, with the root category the store view shows. */
export interface EngineTarget extends TargetCodes {
    websiteId: number;
    storeId: number;
    rootCategoryId: number;
}

/** The chosen website and store view are not in the store. */
export class InstallTargetError extends PlainError {
    constructor(said: PlainText, raw?: string) {
        super(said, raw);
        this.name = 'InstallTargetError';
    }
}

/**
 * The ids for the chosen codes, read from the store.
 *
 * @throws InstallTargetError naming both codes, so the SC can choose again in the Commerce step
 */
export async function resolveEngineTarget(get: CommerceGet, codes: TargetCodes): Promise<EngineTarget> {
    const scope = await storeScopeOf(get, codes.websiteCode, codes.storeCode);
    if (!scope || scope.storeId === undefined) {
        // The codes as the SC chose them in the Commerce step: Commerce has nothing by them, so no names.
        throw new InstallTargetError(
            plainLine`Commerce has no store view ${plainName(codes.storeCode)} on a website ${plainName(codes.websiteCode)}. Choose them again in the Commerce step.`,
        );
    }
    return { ...codes, websiteId: scope.websiteId, storeId: scope.storeId, rootCategoryId: Number(scope.rootCategoryId) };
}

/** A fresh install session pointed at the target. */
export function sessionFor(target: EngineTarget): CatalogSession {
    const session = newCatalogSession(target.storeId);
    session.websiteId = target.websiteId;
    session.websiteCode = target.websiteCode;
    session.storeCode = target.storeCode;
    session.rootCategory = { id: target.rootCategoryId, name: '' };
    return session;
}
