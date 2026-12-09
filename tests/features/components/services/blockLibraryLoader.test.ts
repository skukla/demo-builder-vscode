/**
 * Block Library Loader Tests
 *
 * Tests for block library loading, filtering, and source resolution.
 * Libraries are defined in block-libraries.json and filtered by
 * stack type and package exclusions.
 *
 * Includes config sync tests that verify block-libraries.json stays
 * aligned with the VS Code settings schema in package.json.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
    getAvailableBlockLibraries,
    getNativeBlockLibraries,
    getDefaultBlockLibraryIds,
    getPackageDefaultBlockLibraryIds,
    getBlockLibrarySource,
    getBlockLibraryContentSource,
    getBlockLibraryName,
    isBlockLibraryAvailableForPackage,
    projectBlockLibraries,
} from '@/features/components/services/blockLibraryLoader';
import type { Stack } from '@/types/stacks';

/** Helper to create a minimal Stack object for testing */
function makeStack(overrides: Partial<Stack> = {}): Stack {
    return {
        id: 'eds-paas',
        name: 'Edge Delivery + PaaS',
        description: 'EDS storefront',
        icon: 'eds',
        frontend: 'eds-storefront',
        backend: 'adobe-commerce-paas',
        dependencies: [],
        features: [],
        ...overrides,
    };
}

describe('blockLibraryLoader', () => {
    describe('getAvailableBlockLibraries', () => {
        it('should return libraries for EDS stacks', () => {
            const edsStack = makeStack({ frontend: 'eds-storefront' });
            const libs = getAvailableBlockLibraries(edsStack, 'starter');

            expect(libs.length).toBeGreaterThan(0);
            libs.forEach((lib) => {
                expect(lib.stackTypes).toContain('eds-storefront');
            });
        });

        it('should return no libraries for headless stacks', () => {
            const headlessStack = makeStack({
                id: 'headless-paas',
                frontend: 'headless',
            });
            const libs = getAvailableBlockLibraries(headlessStack, 'citisignal');

            expect(libs).toHaveLength(0);
        });

        it('keeps package-DEFAULT libraries in the available list (demo-team-blocks default for CitiSignal, deselectable)', () => {
            // demo-team-blocks moved from nativeForPackages (locked) to
            // defaultForPackages (pre-selected but deselectable) for citisignal
            // — so it stays selectable here.
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'citisignal');

            const citisignalLib = libs.find((l) => l.id === 'demo-team-blocks');
            expect(citisignalLib).toBeDefined();
        });

        it('should include CitiSignal blocks for non-CitiSignal packages', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'starter');

            const citisignalLib = libs.find((l) => l.id === 'demo-team-blocks');
            expect(citisignalLib).toBeDefined();
            expect(citisignalLib?.type).toBe('storefront');
        });

        it('should not include native libraries in available list (BuildRight blocks native to BuildRight)', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'buildright');

            const buildrightLib = libs.find((l) => l.id === 'buildright-blocks');
            expect(buildrightLib).toBeUndefined();
        });

        it('should NOT offer isle5 to non-Isle5 packages (pinned via onlyForPackages)', () => {
            const edsStack = makeStack();

            for (const pkg of ['citisignal', 'buildright', 'starter']) {
                const libs = getAvailableBlockLibraries(edsStack, pkg);
                const isle5 = libs.find((l) => l.id === 'isle5');
                expect(isle5).toBeUndefined();
            }
        });

        it('should not include isle5 in available list for Isle5 package (native)', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'isle5');

            const isle5 = libs.find((l) => l.id === 'isle5');
            expect(isle5).toBeUndefined();
        });

        it('should return demo-team-blocks as the available library for Isle5 on EDS', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'isle5');

            // Isle5 sees demo-team-blocks — not isle5 (native), not buildright-blocks
            // (pinned), not demo-builder-blocks (always included, never offered)
            expect(libs.map((l) => l.id)).toEqual(['demo-team-blocks']);
        });

        it('should not include pinned libraries for other packages', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'starter');

            // BuildRight blocks are pinned to buildright only
            const buildrightLib = libs.find((l) => l.id === 'buildright-blocks');
            expect(buildrightLib).toBeUndefined();
        });

        it('should return demo-team-blocks for Custom package on EDS', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'starter');

            // Custom sees demo-team-blocks (isle5 and buildright-blocks are pinned to
            // their own packages; demo-builder-blocks is always included, never offered)
            expect(libs.map((l) => l.id)).toEqual(['demo-team-blocks']);
        });

        it('should return demo-team-blocks for CitiSignal on EDS', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'citisignal');

            // CitiSignal sees demo-team-blocks (package-DEFAULT, deselectable);
            // demo-builder-blocks is always included, so it is never a choice
            expect(libs.map((l) => l.id)).toEqual(['demo-team-blocks']);
        });

        it('should NOT offer bodea-blocks to non-Bodea packages (pinned via onlyForPackages)', () => {
            const edsStack = makeStack();

            for (const pkg of ['starter', 'citisignal', 'isle5', 'buildright']) {
                const libs = getAvailableBlockLibraries(edsStack, pkg);
                expect(libs.map((l) => l.id)).not.toContain('bodea-blocks');
            }
        });

        it('should not include bodea-blocks in available list for Bodea package (native)', () => {
            const edsStack = makeStack();
            const libs = getAvailableBlockLibraries(edsStack, 'bodea');

            expect(libs.map((l) => l.id)).not.toContain('bodea-blocks');
        });
    });

    describe('projectBlockLibraries (owner, 2026-10-15)', () => {
        // Demo Builder Blocks carries catalog-menu, the nav built from the Commerce
        // category tree that category pages rely on: every storefront gets it,
        // whatever was ticked, and it is never offered as a choice.
        it('adds the always-included library to what was ticked', () => {
            expect(projectBlockLibraries(['demo-team-blocks'], 'citisignal')).toEqual([
                'demo-team-blocks',
                'demo-builder-blocks',
            ]);
        });

        it('adds it when nothing was ticked, and to a project that never recorded a choice', () => {
            expect(projectBlockLibraries([], 'starter')).toEqual(['demo-builder-blocks']);
            expect(projectBlockLibraries(undefined, 'starter')).toEqual(['demo-builder-blocks']);
        });

        it('never lists it twice', () => {
            expect(projectBlockLibraries(['demo-builder-blocks'], 'starter')).toEqual([
                'demo-builder-blocks',
            ]);
        });

        // EDS-119 (GitHub issue #4, part 2): an agent's create_project records no choice, and
        // this answered only Demo Builder Blocks for Bodea, so the storefront got none of the
        // package's own blocks. The wizard got them only because it ticks natives itself.
        it("adds the package's native library when nothing was ticked: the agent's create", () => {
            expect(projectBlockLibraries([], 'bodea')).toEqual(['bodea-blocks', 'demo-builder-blocks']);
            expect(projectBlockLibraries(undefined, 'bodea')).toEqual(['bodea-blocks', 'demo-builder-blocks']);
        });

        it("answers the wizard's selection, which already names the native, the same way", () => {
            expect(projectBlockLibraries(['bodea-blocks'], 'bodea')).toEqual(['bodea-blocks', 'demo-builder-blocks']);
        });

        it('CONTROL: a library native to another package is not added', () => {
            expect(projectBlockLibraries([], 'citisignal')).not.toContain('bodea-blocks');
        });
    });

    describe('getNativeBlockLibraries', () => {
        it('demo-team-blocks is NOT native for CitiSignal (moved to defaultForPackages)', () => {
            const edsStack = makeStack();
            const natives = getNativeBlockLibraries(edsStack, 'citisignal');

            expect(natives).toHaveLength(0);
        });

        it('should return buildright-blocks as native for BuildRight package', () => {
            const edsStack = makeStack();
            const natives = getNativeBlockLibraries(edsStack, 'buildright');

            expect(natives).toHaveLength(1);
            expect(natives[0].id).toBe('buildright-blocks');
        });

        it('should return isle5 as native for Isle5 package', () => {
            const edsStack = makeStack();
            const natives = getNativeBlockLibraries(edsStack, 'isle5');

            expect(natives).toHaveLength(1);
            expect(natives[0].id).toBe('isle5');
        });

        it('should return no native libraries for Custom package', () => {
            const edsStack = makeStack();
            const natives = getNativeBlockLibraries(edsStack, 'starter');

            expect(natives).toHaveLength(0);
        });

        it('should return bodea-blocks as native for Bodea package', () => {
            const edsStack = makeStack();
            const natives = getNativeBlockLibraries(edsStack, 'bodea');

            expect(natives).toHaveLength(1);
            expect(natives[0].id).toBe('bodea-blocks');
        });

        it('should NOT report bodea-blocks as native for other packages', () => {
            const edsStack = makeStack();

            for (const pkg of ['starter', 'citisignal', 'isle5', 'buildright']) {
                const natives = getNativeBlockLibraries(edsStack, pkg);
                expect(natives.map((l) => l.id)).not.toContain('bodea-blocks');
            }
        });

        it('should return no native libraries for headless stacks', () => {
            const headlessStack = makeStack({
                id: 'headless-paas',
                frontend: 'headless',
            });
            const natives = getNativeBlockLibraries(headlessStack, 'citisignal');

            expect(natives).toHaveLength(0);
        });

        it('withholds a package NATIVE library from a stack it does not support', () => {
            // isle5 IS native to the isle5 package, so this is the case where the
            // stack check is the only thing standing between a headless project and
            // an EDS-only block library.
            const headlessStack = makeStack({ id: 'headless-paas', frontend: 'headless' });

            expect(getNativeBlockLibraries(headlessStack, 'isle5')).toStrictEqual([]);
        });
    });

    describe('getDefaultBlockLibraryIds', () => {
        it('returns empty array when no userDefaults provided and no bundled library has default:true', () => {
            // Contract change (2026-06-09): no bundled library defaults to pre-checked
            // across packages. Package-native libraries (Isle5 for the Isle5 package,
            // etc.) get auto-installed via the native path, separately from this
            // checkbox-default logic. Other libraries are pre-checked only when the
            // user explicitly sets `demoBuilder.blockLibraries.defaults` in VS Code.
            const edsStack = makeStack();
            const defaults = getDefaultBlockLibraryIds(edsStack, 'starter');

            expect(defaults).toStrictEqual([]);
        });

        it('returns empty array for Isle5 package without userDefaults (isle5 is native, not in available)', () => {
            const edsStack = makeStack();
            const defaults = getDefaultBlockLibraryIds(edsStack, 'isle5');

            expect(defaults).not.toContain('isle5');
            expect(defaults).toStrictEqual([]);
        });

        it('does not include storefront-specific libraries as defaults', () => {
            const edsStack = makeStack();
            const defaults = getDefaultBlockLibraryIds(edsStack, 'starter');

            expect(defaults).not.toContain('demo-team-blocks');
            expect(defaults).not.toContain('buildright-blocks');
        });

        it('returns empty array for headless stacks', () => {
            const headlessStack = makeStack({
                id: 'headless-paas',
                frontend: 'headless',
            });
            const defaults = getDefaultBlockLibraryIds(headlessStack, 'citisignal');

            expect(defaults).toHaveLength(0);
        });

        it('uses userDefaults when provided (intersection with available)', () => {
            const edsStack = makeStack();
            const userDefaults = ['demo-team-blocks'];
            const defaults = getDefaultBlockLibraryIds(edsStack, 'starter', userDefaults);

            expect(defaults).not.toContain('isle5');
            expect(defaults).toContain('demo-team-blocks');
        });

        it('filters out native and package-pinned libraries even when userDefaults includes them', () => {
            const edsStack = makeStack();
            const userDefaults = ['isle5', 'buildright-blocks'];
            // BuildRight package should see neither: buildright-blocks is native
            // (auto-installed, not a checkbox) and isle5 is pinned to the isle5
            // package via onlyForPackages.
            const defaults = getDefaultBlockLibraryIds(edsStack, 'buildright', userDefaults);

            expect(defaults).not.toContain('isle5');
            expect(defaults).not.toContain('buildright-blocks');
        });

        it('demo-team-blocks IS a checkbox default for CitiSignal when userDefaults opts in', () => {
            // Since the move to defaultForPackages it is selectable for citisignal,
            // so a user opt-in can also cover it.
            const edsStack = makeStack();
            const defaults = getDefaultBlockLibraryIds(edsStack, 'citisignal', [
                'demo-team-blocks',
            ]);

            expect(defaults).toContain('demo-team-blocks');
        });

        it('returns NOTHING when the user default names nothing available', () => {
            // The intersection is the whole job: a setting naming only unavailable
            // libraries pre-checks none of them, rather than falling back to
            // pre-checking everything the package can see.
            const edsStack = makeStack();

            expect(getDefaultBlockLibraryIds(edsStack, 'starter', ['isle5'])).toStrictEqual([]);
        });

        it('ignores a stale isle5 userDefault for non-isle5 packages (pinned via onlyForPackages)', () => {
            // A leftover `demoBuilder.blockLibraries.defaults` = ['isle5'] setting
            // (the enum no longer offers it) must not pre-check isle5 on other
            // packages — it is only available for the isle5 package itself.
            const edsStack = makeStack();
            const defaults = getDefaultBlockLibraryIds(edsStack, 'starter', ['isle5']);

            expect(defaults).not.toContain('isle5');
        });
    });

    describe('getPackageDefaultBlockLibraryIds (pre-selected but deselectable)', () => {
        it('returns demo-team-blocks for CitiSignal (seeded checked, user can uncheck)', () => {
            const edsStack = makeStack();
            expect(getPackageDefaultBlockLibraryIds(edsStack, 'citisignal')).toEqual([
                'demo-team-blocks',
            ]);
        });

        it('returns demo-team-blocks for Custom (both hybrid packages seed it)', () => {
            const edsStack = makeStack();
            expect(getPackageDefaultBlockLibraryIds(edsStack, 'starter')).toEqual([
                'demo-team-blocks',
            ]);
        });

        it('never seeds demo-builder-blocks: off by default until its first real run passes (category-pages step 3)', () => {
            const edsStack = makeStack();
            for (const pkg of ['citisignal', 'starter', 'isle5', 'bodea', 'buildright']) {
                expect(getPackageDefaultBlockLibraryIds(edsStack, pkg)).not.toContain('demo-builder-blocks');
            }
        });

        it('returns [] for packages the library does not default to', () => {
            const edsStack = makeStack();
            expect(getPackageDefaultBlockLibraryIds(edsStack, 'isle5')).toStrictEqual([]);
        });

        it('returns [] for non-EDS stacks', () => {
            const headlessStack = makeStack({ id: 'headless-paas', frontend: 'headless' });
            expect(getPackageDefaultBlockLibraryIds(headlessStack, 'citisignal')).toStrictEqual([]);
        });
    });

    describe('getBlockLibrarySource', () => {
        it('should return source for isle5', () => {
            const source = getBlockLibrarySource('isle5');

            expect(source).toBeDefined();
            expect(source?.owner).toBe('stephen-garner-adobe');
            expect(source?.repo).toBe('isle5');
            expect(source?.branch).toBe('main');
        });

        it('should return source for demo-team-blocks', () => {
            // ADR-006 Step 5b: source flipped from the retired skukla/citisignal-eds-boilerplate
            // fork to the demo team's accs-citisignal repo.
            const source = getBlockLibrarySource('demo-team-blocks');

            expect(source).toBeDefined();
            expect(source?.owner).toBe('demo-system-stores');
            expect(source?.repo).toBe('accs-citisignal');
        });

        it('should return source for buildright-blocks', () => {
            const source = getBlockLibrarySource('buildright-blocks');

            expect(source).toBeDefined();
            expect(source?.owner).toBe('skukla');
            expect(source?.repo).toBe('buildright-eds');
        });

        it('should return undefined for unknown library', () => {
            const source = getBlockLibrarySource('nonexistent');

            expect(source).toBeUndefined();
        });
    });

    describe('getBlockLibraryContentSource', () => {
        it('should return content source for demo-team-blocks', () => {
            const cs = getBlockLibraryContentSource('demo-team-blocks');

            expect(cs).toBeDefined();
            expect(cs?.org).toBe('demo-system-stores');
            expect(cs?.site).toBe('accs-citisignal');
        });

        it('should return content source for isle5', () => {
            const cs = getBlockLibraryContentSource('isle5');

            expect(cs).toBeDefined();
            expect(cs?.org).toBe('stephen-garner-adobe');
            expect(cs?.site).toBe('isle5');
        });

        it('should return undefined for library without content source', () => {
            const cs = getBlockLibraryContentSource('buildright-blocks');

            expect(cs).toBeUndefined();
        });

        it('should return undefined for unknown library', () => {
            const cs = getBlockLibraryContentSource('nonexistent');

            expect(cs).toBeUndefined();
        });
    });

    describe('isBlockLibraryAvailableForPackage', () => {
        it('should return false for buildright-blocks when package is isle5', () => {
            expect(isBlockLibraryAvailableForPackage('buildright-blocks', 'isle5')).toBe(false);
        });

        it('should return true for buildright-blocks when package is buildright', () => {
            expect(isBlockLibraryAvailableForPackage('buildright-blocks', 'buildright')).toBe(true);
        });

        it('should return true for isle5 only for the isle5 package (onlyForPackages)', () => {
            expect(isBlockLibraryAvailableForPackage('isle5', 'isle5')).toBe(true);
            expect(isBlockLibraryAvailableForPackage('isle5', 'buildright')).toBe(false);
            expect(isBlockLibraryAvailableForPackage('isle5', 'citisignal')).toBe(false);
        });

        it('should return false for unknown library', () => {
            expect(isBlockLibraryAvailableForPackage('nonexistent', 'isle5')).toBe(false);
        });
    });

    describe('getBlockLibraryName', () => {
        it('should return display name for known library', () => {
            expect(getBlockLibraryName('isle5')).toBe('Isle5 Block Collection');
            expect(getBlockLibraryName('demo-team-blocks')).toBe('Demo Team Block Collection');
            expect(getBlockLibraryName('buildright-blocks')).toBe('BuildRight Blocks');
        });

        it('should return the ID as fallback for unknown library', () => {
            expect(getBlockLibraryName('nonexistent')).toBe('nonexistent');
        });
    });

    describe('config sync: block-libraries.json ↔ package.json', () => {
        // Load both config files once for this describe block
        const projectRoot = path.resolve(__dirname, '../../../../');
        const packageJson = JSON.parse(
            fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf-8')
        );
        const blockLibrariesJson = JSON.parse(
            fs.readFileSync(
                path.join(projectRoot, 'src/features/components/config/block-libraries.json'),
                'utf-8'
            )
        );

        // Extract the settings schema from package.json
        const blockLibSection = packageJson.contributes.configuration.find(
            (s: { title: string }) => s.title === 'Block Libraries'
        );
        const settingSchema = blockLibSection?.properties?.['demoBuilder.blockLibraries.defaults'];
        const enumValues: string[] = settingSchema?.items?.enum ?? [];
        const enumDescriptions: string[] = settingSchema?.items?.enumDescriptions ?? [];
        const defaultValue: string[] = settingSchema?.default ?? [];

        // Extract library data from block-libraries.json
        type LibraryEntry = {
            id: string;
            name: string;
            description: string;
            default?: boolean;
            onlyForPackages?: string[];
            alwaysIncluded?: boolean;
        };
        const libraries: LibraryEntry[] = blockLibrariesJson.libraries;

        // Global libraries: those without onlyForPackages — safe to offer as global defaults.
        // Brand-scoped libraries (onlyForPackages set) must NOT appear in the settings enum
        // because they would mislead users into selecting them for incompatible brands.
        // Note: matches production blockLibraryLoader logic — presence of onlyForPackages (even [])
        // marks a library as brand-scoped, consistent with isBlockLibraryAvailableForPackage.
        // An always-included library is not a choice, so it is no default either.
        const globalLibraries = libraries.filter((l) => !l.onlyForPackages && !l.alwaysIncluded);
        const globalLibraryIds = globalLibraries.map((l) => l.id);

        it('should only include global (non-brand-scoped) library IDs in the settings enum', () => {
            // Use order-independent comparison: both arrays must contain the same IDs.
            // Ordering is maintained manually across both files but does not affect correctness.
            expect(enumValues).toHaveLength(globalLibraryIds.length);
            expect(enumValues).toEqual(expect.arrayContaining(globalLibraryIds));
        });

        it('should not include brand-scoped libraries (onlyForPackages) in the settings enum', () => {
            const brandScopedIds = libraries.filter((l) => l.onlyForPackages).map((l) => l.id);
            for (const id of brandScopedIds) {
                expect(enumValues).not.toContain(id);
            }
        });

        it('should have one enumDescription per global library', () => {
            expect(enumDescriptions).toHaveLength(globalLibraries.length);
        });

        it('should include each global library name in its enumDescription', () => {
            // Order-independent: verify each global library has some enumDescription containing its name.
            globalLibraries.forEach((lib) => {
                expect(enumDescriptions.some((d) => d.includes(lib.name))).toBe(true);
            });
        });

        it('should have default array matching libraries with default: true', () => {
            const expectedDefaults = libraries
                .filter((l: { default?: boolean }) => l.default)
                .map((l: { id: string }) => l.id);
            expect(defaultValue).toEqual(expectedDefaults);
        });

        it('should have demoBuilder.blockLibraries.custom setting in package.json', () => {
            const customSetting =
                blockLibSection?.properties?.['demoBuilder.blockLibraries.custom'];
            expect(customSetting).toBeDefined();
            expect(customSetting.type).toBe('array');
            expect(customSetting.default).toStrictEqual([]);
        });
    });

    // Two rules of this module are unreachable through the SHIPPED registry: every
    // library it ships declares `defaultForPackages`, and none sets the legacy
    // `default` flag. Both are rules about a registry we could WRITE — an externally
    // supplied one, or the next library added here — so they are driven against a
    // synthetic registry instead. The config is read ONCE at module load, so the
    // module is re-imported inside `jest.isolateModules`.
    describe('against a synthetic registry', () => {
        /** Load the loader over `libraries` instead of the shipped registry. */
        function loadWith(libraries: unknown[]) {
            let loaded!: typeof import('@/features/components/services/blockLibraryLoader');
            jest.isolateModules(() => {
                jest.doMock('@/features/components/config/block-libraries.json', () => ({
                    version: '1.0.0',
                    libraries,
                }));
                loaded = require('@/features/components/services/blockLibraryLoader');
            });
            return loaded;
        }

        const EDS_SOURCE = { owner: 'acme', repo: 'blocks', branch: 'main' };
        const BASE = {
            name: 'A Library',
            description: 'A library',
            type: 'standalone' as const,
            source: EDS_SOURCE,
            stackTypes: ['eds-storefront'],
        };

        afterEach(() => {
            jest.dontMock('@/features/components/config/block-libraries.json');
        });

        it('a library declaring no defaultForPackages is not seeded for any package', () => {
            const loader = loadWith([
                { ...BASE, id: 'silent' },
                { ...BASE, id: 'seeded', defaultForPackages: ['citisignal'] },
            ]);

            expect(loader.getPackageDefaultBlockLibraryIds(makeStack(), 'citisignal')).toEqual([
                'seeded',
            ]);
        });

        it('falls back to the legacy `default` flag when no userDefaults are supplied', () => {
            // Forward-compat with an externally supplied registry: no bundled
            // library sets this field, so it is the only way to reach the branch.
            const loader = loadWith([
                { ...BASE, id: 'preferred', default: true },
                { ...BASE, id: 'not-preferred' },
            ]);

            expect(loader.getDefaultBlockLibraryIds(makeStack(), 'starter')).toEqual(['preferred']);
        });
    });
});
