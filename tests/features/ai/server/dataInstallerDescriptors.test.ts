/**
 * The Data Installer write rows (Group 8).
 *
 * What is pinned, and why:
 *
 * - **The export name echo**, checked BEFORE dispatch. An export writes into a
 *   catalog other teams read; a confirm alone is the bar for your own project.
 * - **`validate_datapack_import` is UNGATED.** Gating the dry run would push an
 *   agent toward the real import to find out whether a request is well-formed,
 *   which is the opposite of why it exists. Asserted so nobody "tidies" it into
 *   consistency with its siblings.
 * - **The export item page size.** `listExportItems` asks the service for 1,000
 *   rows; unpaged, that is phase 2's 25KB finding all over again.
 */

import {
    DATA_INSTALLER_DESCRIPTORS,
} from '@/features/ai/server/dataInstallerDescriptors';
import { plain } from '@/core/utils/plainText';
import { importHandlers } from '@/features/data-installer/handlers/importHandlers';
import { ErrorCode } from '@/types/errorCodes';
import type { HandlerResponse } from '@/types/handlers';

const row = (tool: string) => DATA_INSTALLER_DESCRIPTORS.find((d) => d.tool === tool);

// Twenty-five since update_datapack (step-07 U1, 2026-11-14); twenty-four since Phase 8 removed copy_library_datapack_to_installer (D7, 2026-11-13); twenty-five since clear_commerce_instance (step 06 C6, 2026-11-13); twenty-four since restore_datapack (Phase 3/5, 2026-11-12); twenty-three since undo_last_save (Phase 2, 2026-11-12; twenty-two since verify_datapack_install, the count
// in this test's name had stayed at twenty-one); twenty-one since build_datapack_from_export (2026-11-05); twenty since mark_demo_builder_datapack (beta.153); nineteen since share_datapack (owner, 2026-10-30); eighteen since datapack-engine step 10 added
// check_demo_data and clear_demo_data (sixteen since step 07 added rename_datapack, fifteen since step 05).
it('registers the twenty-five tools, and only those', () => {
    expect(DATA_INSTALLER_DESCRIPTORS.map((d) => d.tool).sort()).toEqual([
        'add_datapack_from_file',
        'build_datapack_from_export',
        'check_demo_data',
        'clear_commerce_instance',
        'clear_demo_data',
        'create_datapack',
        'delete_library_datapack',
        'get_datapack_import_status',
        'get_datapack_import_target',
        'install_datapack',
        'list_datapack_export_items',
        'list_datapack_import_scopes',
        'mark_demo_builder_datapack',
        'preview_datapack_changes',
        'read_datapack_file',
        'rename_datapack',
        'restore_datapack',
        'save_datapack_zip',
        'save_store_changes_to_pack',
        'share_datapack',
        'undo_last_save',
        'uninstall_datapack',
        'update_datapack',
        'validate_datapack_import',
        'verify_datapack_install',
    ]);
});

it('every row dispatches to a handler that actually exists', () => {
    // Indexed as a plain record: `defineHandlers` gives the map a literal type
    // with no string index signature, and a row's `type` is a plain string.
    const handlers = importHandlers as unknown as Record<string, unknown>;
    for (const d of DATA_INSTALLER_DESCRIPTORS) {
        expect(handlers[d.type]).toBeDefined();
    }
});

describe('gates', () => {
    // Saving a file into the project is not gated: it changes no store and no instance.
    it('gates exactly the fourteen writes that reach a store or an instance', () => {
        const gated = DATA_INSTALLER_DESCRIPTORS.filter((d) => d.confirm).map((d) => d.tool);
        expect(gated.sort()).toEqual([
            'add_datapack_from_file',
            'clear_commerce_instance',
            'clear_demo_data',
            'create_datapack',
            'delete_library_datapack',
            'install_datapack',
            'mark_demo_builder_datapack',
            'rename_datapack',
            'restore_datapack',
            'save_store_changes_to_pack',
            'share_datapack',
            'undo_last_save',
            'uninstall_datapack',
            'update_datapack',
        ]);
    });

    it('leaves the dry run ungated on purpose', () => {
        // If this ever fails because someone added `confirm: true` "for
        // consistency": the dry run is how an agent avoids the gated call.
        expect(row('validate_datapack_import')!.confirm).toBeUndefined();
    });

    it('leaves every read ungated', () => {
        for (const tool of [
            'get_datapack_import_target',
            'list_datapack_import_scopes',
            'get_datapack_import_status',
            'list_datapack_export_items',
        ]) {
            expect(row(tool)!.confirm).toBeUndefined();
        }
    });
});

describe('create_datapack name echo', () => {
    const preflight = () => row('create_datapack')!.preflight!;

    it('refuses when the echo does not match', () => {
        const out = preflight()({ datapackName: 'aco-pack', confirmName: 'wrong' }) as { error: string };

        expect(out.error).toMatch(/confirmName:"aco-pack"/);
    });

    it('refuses when no echo is given at all', () => {
        expect(preflight()({ datapackName: 'shared-pack' })).toBeDefined();
    });

    // The service's export into the shared catalog was deleted on 2026-11-06 (DI-12): a named pack is the library's.
    it('names the library it writes into, never the shared catalog', () => {
        const out = preflight()({ datapackName: 'aco_acme', aco: true }) as { error: string };

        expect(out).toEqual({ error: 'create_datapack writes "aco_acme" into My Datapacks. To proceed, call again with confirmName:"aco_acme".' });
    });

    it('allows dispatch when the echo matches', () => {
        expect(
            preflight()({ datapackName: 'shared-pack', confirmName: 'shared-pack' }),
        ).toBeUndefined();
    });

    // Step 14: a save from the store names no pack and writes none to the shared catalog.
    it('needs no echo from a call naming no pack, which writes into the demo\'s own pack', () => {
        expect(preflight()({ selections: { products: { sku: ['VR-Rack'] } } })).toBeUndefined();
    });

    // A call naming no pack writes the project's own: a stray echo has nothing to match, so it passes.
    it('lets a call naming no pack through even with a confirmName', () => {
        expect(preflight()({ confirmName: 'anything', wholeKinds: ['products'] })).toBeUndefined();
    });
});

// Owner, 2026-11-14 ("Close it"): an agent cannot take the Demo Builder mark off, since that would
// reopen the Delete step-07 A1 refuses. The screen can (Remove Demo Builder Mark), through the same
// handler, so the refusal sits on the agent's tool, before dispatch, and only there.
describe('mark_demo_builder_datapack refuses to unmark, for agents only', () => {
    const preflight = () => row('mark_demo_builder_datapack')!.preflight!;

    it('answers demoBuilder:false with the refusal, so the handler never runs', () => {
        expect(preflight()({ datapackName: 'frescopa', demoBuilder: false, confirm: true })).toEqual({
            refused: "Demo Builder datapacks can't be unmarked by an agent.",
            code: ErrorCode.INVALID_OPERATION,
        });
    });

    it('lets a mark through to the handler', () => {
        expect(preflight()({ datapackName: 'frescopa', demoBuilder: true, confirm: true })).toBeUndefined();
    });
});

describe('list_datapack_export_items paging', () => {
    const shape = () => row('list_datapack_export_items')!.shape!;

    /** The service's own page shape — `listExportItems` returns `ExportItemPage`. */
    const page = (count: number): HandlerResponse => ({
        success: true,
        data: {
            items: Array.from({ length: count }, (_, i) => ({ sku: `SKU-${i}`, name: `Item ${i}` })),
            totalCount: count,
            excludedCount: 3,
        },
    });

    it('caps the page at the agent default', () => {
        const out = JSON.parse(shape()(page(500), {}));

        expect(out.items).toHaveLength(20);
        expect(out.returned).toBe(20);
    });

    it('reports the service totalCount, not the page length', () => {
        const out = JSON.parse(shape()(page(500), {}));

        // The distinction phase 2 paid for: `total: 20` for a 23-row catalog came
        // from recomputing an envelope field the service already sends.
        expect(out.totalCount).toBe(500);
    });

    it('keeps excludedCount — "8 of 9, one excluded" is the useful part', () => {
        expect(JSON.parse(shape()(page(5), {})).excludedCount).toBe(3);
    });

    it("keeps inPackCount, Demo Builder's count of what the pack being saved holds already", () => {
        const res: HandlerResponse = { success: true, data: { items: [], totalCount: 4, excludedCount: 0, inPackCount: 4 } };

        expect(JSON.parse(shape()(res, {})).inPackCount).toBe(4);
    });

    it('honours an explicit limit', () => {
        const out = JSON.parse(shape()(page(500), { limit: 3 }));
        expect(out.items).toHaveLength(3);
    });

    it('passes a failure through untouched', () => {
        const out = JSON.parse(shape()({ success: false, error: plain('nope') }, {}));
        expect(out).toEqual({ success: false, error: 'nope' });
    });

    // The service answering with no data at all is not an error, and inventing
    // a page for it — or reaching into one that is not there — is worse.
    it('answers with an empty page when the response carries no data', () => {
        expect(JSON.parse(shape()({ success: true }, {}))).toStrictEqual({
            items: [],
            returned: 0,
        });
    });

    it('omits counts the service did not send rather than inventing them', () => {
        const out = JSON.parse(shape()({ success: true, data: { items: [] } }, {}));

        expect(out.totalCount).toBeUndefined();
        expect(out.excludedCount).toBeUndefined();
        expect(out.returned).toBe(0);
    });
});

// A descriptor row is a set of DECLARATIONS the MCP registration acts on before
// any handler runs — which sign-in is required, whether the tool is exposed as a
// read, and what a caller may send. Nothing else checks them.
describe('what each row declares', () => {
    // read_datapack_file and build_datapack_from_export only touch local files, so they need no sign-in.
    it('requires an Adobe sign-in on every row that reaches a service', () => {
        const local = new Set(['read_datapack_file', 'build_datapack_from_export']);
        for (const d of DATA_INSTALLER_DESCRIPTORS) {
            expect(d.needsAuth).toStrictEqual(local.has(d.tool) ? [] : ['adobe']);
        }
    });

    // readOnly is what the write-gating machinery reads. The dry run is a read;
    // the three that touch a live instance or the shared catalog are not.
    it('exposes nine reads and sixteen writes', () => {
        const byFlag = (readOnly: boolean) =>
            DATA_INSTALLER_DESCRIPTORS.filter((d) => d.readOnly === readOnly)
                .map((d) => d.tool)
                .sort();

        expect(byFlag(true)).toEqual([
            'check_demo_data',
            'get_datapack_import_status',
            'get_datapack_import_target',
            'list_datapack_export_items',
            'list_datapack_import_scopes',
            'preview_datapack_changes',
            'read_datapack_file',
            'validate_datapack_import',
            'verify_datapack_install',
        ]);
        expect(byFlag(false)).toEqual([
            'add_datapack_from_file',
            'build_datapack_from_export',
            'clear_commerce_instance',
            'clear_demo_data',
            'create_datapack',
            'delete_library_datapack',
            'install_datapack',
            'mark_demo_builder_datapack',
            'rename_datapack',
            'restore_datapack',
            'save_datapack_zip',
            'save_store_changes_to_pack',
            'share_datapack',
            'undo_last_save',
            'uninstall_datapack',
            'update_datapack',
        ]);
    });
});

// Each row's keys, closed lists and bounds are pinned in dataInstallerDescriptors-schemas.test.ts.
describe('what each row accepts', () => {
    // Step 06 C3: clear_demo_data uninstalls the project's datapack first, so it takes the same answer
    // about the user's changes as reset_project and delete_project, read the same way.
    it("says clear_demo_data uninstalls the project's datapack first, and what refuses", () => {
        expect(row('clear_demo_data')!.description).toMatch(/uninstalls this project's datapack first/);
        expect(row('clear_demo_data')!.description).toMatch(/CHANGES_NEED_ANSWER/);
        expect(row('check_demo_data')!.description).toMatch(/as if this project's datapack were already uninstalled/);
    });

    // Step 03, S6 (decisions J8-1, Phase 8): the screen's Replace became Switch, so the tool says it too.
    it('calls installing another pack over the project\'s a switch, as the screen does', () => {
        const { description } = row('install_datapack')!;
        const changes = row('install_datapack')!.inputSchema!.changes.description;

        expect(description).toContain("the screen's Switch");
        expect(description).not.toMatch(/\breplaces it\b/u);
        expect(changes).not.toMatch(/^Replacing/u);
        expect(changes).toContain('switch');
    });

    it('lets uninstall_datapack omit dataTypes, since its record decides, but not an import or a dry run', () => {
        expect(() => row('uninstall_datapack')!.inputSchema!.dataTypes.parse(undefined)).not.toThrow();
        expect(() => row('install_datapack')!.inputSchema!.dataTypes.parse(undefined)).toThrow();
        expect(() => row('validate_datapack_import')!.inputSchema!.dataTypes.parse(undefined)).toThrow();
    });

    it('says what the ticks mean, for an import and for a removal', () => {
        expect(row('install_datapack')!.description).toContain('Only the dataTypes named install, with what they need');
        expect(row('install_datapack')!.description).toContain('A kind left out is left alone');
        expect(row('uninstall_datapack')!.description).toContain('takes everything the install record lists, whatever dataTypes names');
    });

    it('says what uninstall_datapack does about changes, including what the setting does', () => {
        const { description } = row('uninstall_datapack')!;

        expect(description).toContain('uninstalls nothing until changes answers');
        expect(description).toContain('demoBuilder.dataInstaller.changesOnRemoval');
    });

    // Step 03, S5: the refusal's reason is the one Dry Run's Fix with AI names, and the tool says
    // the same fix, so an agent reaches it without the button.
    it('tells an agent how to fix what a refused dry run names, and not to install unasked', () => {
        const { description } = row('validate_datapack_import')!;

        expect(description).toContain('save_datapack_zip, correct the rows, add_datapack_from_file');
        expect(description).toContain('run this again');
        expect(description).toContain('install only when the user asks');
    });

    // Step 14: what the SC added by hand goes in when picked; no pack named saves the project's, or picks alone.
    // Save As's name makes a new pack of the user's (2026-11-03).
    it('takes the picks as {kind: {field: [ids]}} and a non-empty Save As name', () => {
        const schema = row('save_store_changes_to_pack')!.inputSchema!;
        expect(() => schema.selections.parse({ products: { sku: ['VR-Rack'] }, cart_rules: { rule_id: [7] } })).not.toThrow();
        expect(() => schema.selections.parse({ products: ['VR-Rack'] })).toThrow();
        expect(schema.saveAs.parse({ displayName: 'My Bodea' })).toEqual({ displayName: 'My Bodea' });
        expect(() => schema.saveAs.parse({ displayName: '' })).toThrow();
    });

    // step-07 E2 (S3-a): a whole data type needs no ids; an unknown one is refused before dispatch.
    it('takes whole data types on both saves, refusing a kind that cannot be picked', () => {
        for (const tool of ['save_store_changes_to_pack', 'create_datapack']) {
            const schema = row(tool)!.inputSchema!;
            expect(schema.wholeKinds.parse(['products', 'customers'])).toEqual(['products', 'customers']);
            expect(() => schema.wholeKinds.parse(['orders'])).toThrow();
        }
    });

    // step-07 E1 (P4-Q3): the agent's changes read counts what was added by hand, when asked.
    it('lets the preview count what was added by hand since the install', () => {
        const preview = row('preview_datapack_changes')!;
        expect(preview.inputSchema!.added.parse(true)).toBe(true);
        expect(preview.description).toContain('With added:true it also answers added');
    });

    // Overview 7b (2026-11-10): no picks with a datapack, so no tool points an agent at `unused`.
    it('tells an agent picks go only with no datapack, and names no unused list', () => {
        const save = row('save_store_changes_to_pack')!.description;
        expect(save).toContain('selections only for a save with no datapack');
        expect(save).not.toMatch(/unused/u);
        expect(row('list_datapack_export_items')!.description).not.toMatch(/unused/u);
    });

    it('asks the two project-derived reads for nothing at all', () => {
        for (const tool of ['get_datapack_import_target', 'list_datapack_import_scopes']) {
            expect(row(tool)!.inputSchema).toBeUndefined();
        }
    });


    // An empty dataTypes is a request that would do nothing, and an agent that
    // sends one has misunderstood the call rather than made a small mistake.
    it('requires at least one data type wherever dataTypes appears', () => {
        for (const tool of [
            'validate_datapack_import',
            'install_datapack',
            'uninstall_datapack',
            'create_datapack',
        ]) {
            const dataTypes = row(tool)!.inputSchema!.dataTypes;

            expect(() => dataTypes.parse([])).toThrow();
            expect(() => dataTypes.parse(['products', 'categories'])).not.toThrow();
        }
    });
});
