/**
 * finishSetupOf — the steps a run left on the project (PL-101), as the setup guide lists them:
 * Republish the Code from the project's record, and the datapack's root-category step from its
 * install record, with where the SC is on each.
 */

import { finishSetupOf, finishSetupStatus } from '@/features/dashboard/services/finishSetup';
import type { PackRootStep } from '@/features/data-installer/services/demoBuilderEngine/packRootStep';
import { createMockProject } from '../../../helpers/projectFake';

const ROOT: PackRootStep = {
    state: 'open',
    storeCode: 'main_store',
    storeName: 'Main Store',
    rootId: 42,
    rootName: 'Frescopa',
    storeRootId: 2,
    sharedWith: 'Luma Store',
};

describe('finishSetupOf', () => {
    it('lists nothing when no run left anything', () => {
        expect(finishSetupOf(createMockProject(), undefined)).toStrictEqual([]);
    });

    it('lists Republish the Code, open, naming the files the live site does not serve yet', () => {
        const project = createMockProject({
            finishSetup: {
                'republish-code': { files: ['scripts/commerce.js', 'blocks/header/header.js'] },
            },
        });

        const [step] = finishSetupOf(project, undefined);

        expect(step).toMatchObject({
            id: 'republish-code',
            title: 'Republish the Code',
            state: 'open',
            checkable: true,
            applicable: true,
            checkState: 'unchecked',
        });
        expect(step).not.toHaveProperty('setup');
        expect(step.why).toContain('scripts/commerce.js, blocks/header/header.js');
    });

    it('keeps a finished step, shown done, with what its check found', () => {
        const project = createMockProject({
            finishSetup: {
                'republish-code': {
                    files: ['scripts/commerce.js'],
                    state: 'done',
                    lastCheck: 'passed',
                    note: 'Served.',
                },
            },
        });

        expect(finishSetupOf(project, undefined)[0]).toMatchObject({
            state: 'done',
            lastCheck: 'passed',
            checkState: 'passed',
            note: 'Served.',
        });
    });

    it("lists the datapack's root step as Set the Root Category, after the code step", () => {
        const project = createMockProject({
            finishSetup: { 'republish-code': { files: ['scripts/a.js'] } },
        });

        const steps = finishSetupOf(project, ROOT);

        expect(steps.map((step) => step.id)).toStrictEqual([
            'republish-code',
            'pack-root-category',
        ]);
        expect(steps[1]).toMatchObject({
            title: 'Set the Root Category',
            state: 'open',
            checkable: true,
        });
    });

    it("shows the root step skipped when the SC skipped it on the project's record", () => {
        const project = createMockProject({
            finishSetup: { 'pack-root-category': { state: 'dismissed' } },
        });

        expect(finishSetupOf(project, ROOT)[0]).toMatchObject({
            id: 'pack-root-category',
            state: 'dismissed',
        });
    });

    it('CONTROL: the root step reads as its install record says when the project holds no state for it', () => {
        expect(finishSetupOf(createMockProject(), { ...ROOT, state: 'done' })[0]).toMatchObject({
            state: 'done',
        });
    });

    it('leaves out a code step with no files: there is nothing for its check to look at', () => {
        const project = createMockProject({ finishSetup: { 'republish-code': { files: [] } } });

        expect(finishSetupOf(project, undefined)).toStrictEqual([]);
    });

    it('titles the step Republish the Storefront when the settings are part of it', () => {
        const project = createMockProject({
            finishSetup: { 'republish-code': { files: ['scripts/a.js'], settings: true } },
        });

        const [step] = finishSetupOf(project, undefined);

        expect(step).toMatchObject({
            id: 'republish-code',
            title: 'Republish the Storefront',
            where: 'Project Dashboard > Republish',
            checkable: true,
            applicable: true,
        });
        expect(step.why).toContain('config.json');
        expect(step.why).toContain('scripts/a.js');
    });

    it('lists the settings-only step, titled Republish the Storefront, with no file named', () => {
        const project = createMockProject({
            finishSetup: { 'republish-code': { settings: true } },
        });

        const [step] = finishSetupOf(project, undefined);

        expect(step).toMatchObject({ id: 'republish-code', title: 'Republish the Storefront' });
        expect(step.why).toContain('config.json');
        expect(step.why).not.toContain('code file');
    });

    it('lists Repair the Site Configuration, open, pointing at the repair command', () => {
        const project = createMockProject({ finishSetup: { 'site-config': {} } });

        const [step] = finishSetupOf(project, undefined);

        expect(step).toMatchObject({
            id: 'site-config',
            title: 'Repair the Site Configuration',
            where: 'Command Palette > Demo Builder: Repair Site Configuration',
            path: ['Command Palette', 'Demo Builder: Repair Site Configuration'],
            state: 'open',
            checkState: 'unchecked',
            checkable: true,
            applicable: true,
        });
        expect(step.why).toContain('product pages do not load');
    });

    it('sends the SC to Site Access first when the write was refused, outside Apply', () => {
        const project = createMockProject({ finishSetup: { 'site-config': { refused: true } } });

        const [step] = finishSetupOf(project, undefined);

        expect(step.applicable).toBe(false);
        expect(step.why).toContain('no admin role');
        expect(step.path).toStrictEqual(['Project Dashboard', 'Site Access']);
        expect(step.then).toContain('Demo Builder: Repair Site Configuration');
    });

    it('orders the steps site configuration, code, then root category', () => {
        const project = createMockProject({
            finishSetup: {
                'republish-code': { files: ['scripts/a.js'] },
                'site-config': {},
            },
        });

        expect(finishSetupOf(project, ROOT).map((step) => step.id)).toStrictEqual([
            'site-config',
            'republish-code',
            'pack-root-category',
        ]);
    });

    it('names the root step on the guide\'s step rail by its action, Set the Root Category', () => {
        const [step] = finishSetupOf(createMockProject(), ROOT);

        expect(step.label ?? step.title).toBe('Set the Root Category');
    });
});

describe('finishSetupStatus', () => {
    const code = (state: 'open' | 'done' | 'dismissed') =>
        finishSetupOf(
            createMockProject({
                finishSetup: {
                    'republish-code': {
                        files: ['scripts/a.js'],
                        ...(state === 'open' ? {} : { state }),
                    },
                },
            }),
            undefined,
        );

    it('says nothing when no run left a step', () => {
        expect(finishSetupStatus([])).toBeUndefined();
    });

    it('marks the Republish tile due while Republish the Code is open', () => {
        expect(finishSetupStatus(code('open'))).toMatchObject({ remaining: 1, republishDue: true });
        expect(finishSetupStatus(code('open'))).not.toHaveProperty('adminDue');
    });

    it('marks Manage Commerce due while Set the Root Category is open', () => {
        const status = finishSetupStatus(finishSetupOf(createMockProject(), ROOT));

        expect(status).toMatchObject({ remaining: 1, adminDue: true });
        expect(status).not.toHaveProperty('republishDue');
    });

    it('keeps a finished or skipped step listed, with nothing remaining and no tile due', () => {
        for (const state of ['done', 'dismissed'] as const) {
            const status = finishSetupStatus(code(state));
            expect(status).toStrictEqual({ items: code(state), remaining: 0 });
        }
    });
});
