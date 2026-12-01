/**
 * The failed install's rules (step-04 S7): recorded when a creation install does not end in
 * success, cleared by a later success of that datapack or by the project naming another or none,
 * bumped by a later failure of it. P4-Q11: a run that ends partly installed counts as failed, with
 * the run's reason.
 */

import {
    creationFailure,
    dropStaleFailure,
    installFailedOf,
    recordCreationInstall,
    recordInstallEnd,
    recordLaterInstall,
} from '@/features/data-installer/services/installFailure';
import { NO_ANSWER_IN_TIME, plain } from '@/core/utils/plainText';
import type { Project } from '@/types/base';
import { createMockProject } from '../../../helpers/projectFake';
import { createMockStateManager } from '../../../helpers/stateManagerFake';
import {
    DATAPACK_INSTALL_FAILURE,
    FAILED_PACK,
} from '../../../helpers/datapackInstallFailureFixtures';

const AT = new Date('2026-11-12T11:00:00.000Z');
const PACK = { name: FAILED_PACK.name, version: FAILED_PACK.version };

/** A failure in Demo Builder's words, and the run's raw words behind it (DI-27). */
const REFUSED = { shown: plain('Commerce refused the products.'), reason: 'POST /V1/products 400 {"message":"sku"}' };
const AGAIN = { shown: plain('Still refused.'), reason: 'POST /V1/products 400 again' };

function failedProject(overrides: Partial<Project> = {}): Project {
    return createMockProject({
        path: '/p/acme',
        datapack: FAILED_PACK,
        datapackInstallFailure: { ...DATAPACK_INSTALL_FAILURE },
        ...overrides,
    });
}

describe('creationFailure: which creation runs failed, and why, both ways (DI-27)', () => {
    it('is nothing for a run that succeeded', () => {
        expect(creationFailure({ ran: true, outcome: 'success', perType: {} })).toBeUndefined();
    });

    // Skipped is not failed: nothing was written, and a Retry would skip again.
    it('is nothing for a skipped run', () => {
        expect(creationFailure({ ran: false, skipped: true, reason: 'No website.' })).toBeUndefined();
    });

    it("shows Demo Builder's own sentence for a partly installed run, keeping the raw words (P4-Q11)", () => {
        expect(
            creationFailure({
                ran: true,
                outcome: 'partial',
                perType: {},
                reason: 'POST /V1/products 400',
                said: plain('Commerce refused the products.'),
            })
        ).toStrictEqual({ shown: 'Commerce refused the products.', reason: 'POST /V1/products 400' });
    });

    // Commerce's own words are translated today; other unknown text passes through until slice 5.
    it("translates Commerce's raw words with no sentence of ours, never showing the route or status", () => {
        const raw = 'Commerce answered 500 for POST /V1/products: {"message":"Internal Error"}';
        const failure = creationFailure({ ran: true, outcome: 'partial', perType: {}, reason: raw });

        expect(failure?.reason).toBe(raw);
        expect(failure?.shown).not.toMatch(/V1|500|POST/);
    });

    it('says the install did not finish when a partly installed run gave no reason', () => {
        expect(creationFailure({ ran: true, outcome: 'partial', perType: {} })).toStrictEqual({
            shown: 'The install did not finish.',
            reason: 'The install did not finish.',
        });
    });

    it('says it did not start when a run that never started gave no reason', () => {
        expect(creationFailure({ ran: false })).toStrictEqual({
            shown: 'The install did not start.',
            reason: 'The install did not start.',
        });
    });
});

describe('recordCreationInstall', () => {
    it('records a failed creation install against the pack, with no retries yet', () => {
        const project = createMockProject({ datapack: FAILED_PACK });

        expect(recordCreationInstall(project, PACK, REFUSED, AT)).toBe(true);

        expect(project.datapackInstallFailure).toStrictEqual({
            ...PACK,
            reason: REFUSED.reason,
            shown: REFUSED.shown,
            at: AT.toISOString(),
            retries: 0,
        });
    });

    // An Edit that installs the same pack again after a failure: one more try that did not help.
    it('bumps the retries of a record already naming the pack', () => {
        const project = failedProject();

        recordCreationInstall(project, PACK, AGAIN, AT);

        expect(project.datapackInstallFailure).toStrictEqual({
            ...PACK,
            reason: AGAIN.reason,
            shown: AGAIN.shown,
            at: AT.toISOString(),
            retries: 1,
        });
    });

    it('clears the record when the install succeeds', () => {
        const project = failedProject();

        expect(recordCreationInstall(project, PACK, undefined, AT)).toBe(true);

        expect(project.datapackInstallFailure).toBeUndefined();
    });

    // Creation may settle on another pack before installing (`settleArrivingPack`).
    it('drops a record about a pack the project no longer names, even on a success', () => {
        const project = failedProject({ datapack: { name: 'luma', version: '1.0.0' } });

        expect(recordCreationInstall(project, { name: 'luma', version: '1.0.0' }, undefined, AT)).toBe(true);
        expect(project.datapackInstallFailure).toBeUndefined();
    });

    it('changes nothing for a success with no record', () => {
        const project = createMockProject({ datapack: FAILED_PACK });

        expect(recordCreationInstall(project, PACK, undefined, AT)).toBe(false);
        expect(project.datapackInstallFailure).toBeUndefined();
    });
});

describe('recordLaterInstall: an install from the Datapacks screen or an agent', () => {
    it('clears the record when that datapack installs successfully', () => {
        const project = failedProject();

        expect(recordLaterInstall(project, PACK, undefined, AT)).toBe(true);
        expect(project.datapackInstallFailure).toBeUndefined();
    });

    it('bumps the retries when that datapack fails again, keeping the latest reason', () => {
        const project = failedProject();

        expect(recordLaterInstall(project, PACK, AGAIN, AT)).toBe(true);
        expect(project.datapackInstallFailure).toStrictEqual({
            ...PACK,
            reason: AGAIN.reason,
            shown: AGAIN.shown,
            at: AT.toISOString(),
            retries: 1,
        });
    });

    // Only creation starts a record: a later failure of a pack never recorded is the job window's to show.
    it('starts no record for a failure nothing recorded before', () => {
        const project = createMockProject({ datapack: FAILED_PACK });

        expect(recordLaterInstall(project, PACK, REFUSED, AT)).toBe(false);
        expect(project.datapackInstallFailure).toBeUndefined();
    });

    it('leaves a record about another version alone', () => {
        const project = failedProject();

        expect(
            recordLaterInstall(project, { name: 'bodea', version: '2.0.0' }, undefined, AT)
        ).toBe(false);
        expect(project.datapackInstallFailure).toStrictEqual(DATAPACK_INSTALL_FAILURE);
    });
});

describe('dropStaleFailure: the project naming another datapack, or none', () => {
    it('drops the record when the project names no datapack', () => {
        const project = failedProject({ datapack: undefined });

        expect(dropStaleFailure(project)).toBe(true);
        expect(project.datapackInstallFailure).toBeUndefined();
    });

    it('drops the record when the project names another datapack', () => {
        const project = failedProject({ datapack: { name: 'luma', version: '1.0.0' } });

        dropStaleFailure(project);

        expect(project.datapackInstallFailure).toBeUndefined();
    });

    it('keeps the record while the project names that datapack', () => {
        const project = failedProject();

        expect(dropStaleFailure(project)).toBe(false);
        expect(project.datapackInstallFailure).toStrictEqual(DATAPACK_INSTALL_FAILURE);
    });
});

describe('installFailedOf: the read', () => {
    it("gives the plain sentence, the retries and the raw words for agents when the record names the project's datapack", () => {
        const project = failedProject({ datapackInstallFailure: { ...PACK, ...REFUSED, at: AT.toISOString(), retries: 2 } });

        expect(installFailedOf(project)).toStrictEqual({ shown: REFUSED.shown, retries: 2, agentDetail: REFUSED.reason });
    });

    it('gives no agentDetail when the raw words were the sentence itself', () => {
        const said = plain('The install did not finish.');
        const project = failedProject({ datapackInstallFailure: { ...PACK, reason: said, shown: said, at: AT.toISOString(), retries: 0 } });

        expect(installFailedOf(project)).toStrictEqual({ shown: said, retries: 0 });
    });

    // Property 3 and owner decision 5: a record written before `shown` existed is read through the
    // translator, so its raw words never reach a screen.
    it('translates an old record with no sentence, keeping its raw words for agents', () => {
        const raw = 'Commerce answered 503 for POST /V1/products: Service Unavailable';
        const project = failedProject({ datapackInstallFailure: { ...PACK, reason: raw, at: AT.toISOString(), retries: 0 } });

        const failed = installFailedOf(project);

        expect(failed?.shown).not.toMatch(/V1|503|POST/);
        expect(failed?.agentDetail).toBe(raw);
    });

    // PL-124 slice 6. Not pinned yet: raw words the translator does not know (a Node ENOENT path)
    // still pass through it (src/features/data-installer/plainFailure.ts, `if (!fromCommerce)`);
    // slice 5 removes that, and its case joins here then.
    it('says an old record with a known meaning in exactly those plain words', () => {
        const raw = 'connect ETIMEDOUT 10.0.0.1:443';
        const project = failedProject({ datapackInstallFailure: { ...PACK, reason: raw, at: AT.toISOString(), retries: 0 } });

        expect(installFailedOf(project)).toStrictEqual({ shown: NO_ANSWER_IN_TIME, retries: 0, agentDetail: raw });
    });

    it('gives nothing for a record about another datapack', () => {
        expect(
            installFailedOf(failedProject({ datapack: { name: 'luma', version: '1.0.0' } }))
        ).toBeUndefined();
    });

    // Property 3: a project from before the field existed.
    it('gives nothing for a project with no record, or none at all', () => {
        expect(installFailedOf(createMockProject({ datapack: FAILED_PACK }))).toBeUndefined();
        expect(installFailedOf(undefined)).toBeUndefined();
    });
});

describe('recordInstallEnd: the writer behind the job watcher', () => {
    it('saves the open project with the record cleared after a success', async () => {
        const stateManager = createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(failedProject()),
        });

        await recordInstallEnd(stateManager, '/p/acme', PACK, undefined, AT);

        expect(stateManager.saveProject).toHaveBeenCalledTimes(1);
        const saved = stateManager.saveProject.mock.calls[0][0];
        expect(saved.datapack).toStrictEqual(FAILED_PACK);
        expect(saved.datapackInstallFailure).toBeUndefined();
    });

    it('saves the bumped record after a failure', async () => {
        const stateManager = createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(failedProject()),
        });

        await recordInstallEnd(stateManager, '/p/acme', PACK, AGAIN, AT);

        expect(stateManager.saveProject).toHaveBeenCalledWith(
            expect.objectContaining({
                datapackInstallFailure: {
                    ...PACK,
                    reason: AGAIN.reason,
                    shown: AGAIN.shown,
                    at: AT.toISOString(),
                    retries: 1,
                },
            })
        );
    });

    it('writes nothing when nothing changed', async () => {
        const stateManager = createMockStateManager({
            getCurrentProject: jest
                .fn()
                .mockResolvedValue(createMockProject({ path: '/p/acme', datapack: FAILED_PACK })),
        });

        await recordInstallEnd(stateManager, '/p/acme', PACK, undefined, AT);

        expect(stateManager.saveProject).not.toHaveBeenCalled();
    });

    // The SC may have opened another project while the install ran.
    it('writes nothing when the open project is not the one the install started from', async () => {
        const stateManager = createMockStateManager({
            getCurrentProject: jest.fn().mockResolvedValue(failedProject({ path: '/p/other' })),
        });

        await recordInstallEnd(stateManager, '/p/acme', PACK, undefined, AT);

        expect(stateManager.saveProject).not.toHaveBeenCalled();
    });
});
