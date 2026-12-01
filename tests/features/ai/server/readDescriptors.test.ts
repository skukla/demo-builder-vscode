/**
 * READ_DESCRIPTORS — pin the read-tool catalog rows to their handler map/type.
 * Generic dispatch/shaping is covered in toolDescriptors.test.ts; here we assert
 * the catalog wiring so a row can't silently point at the wrong handler.
 */

import { z } from 'zod';
import { descriptorFor, shapeOf, shaped } from './readDescriptors.testUtils';

import { notYetPlain } from '@/core/utils/plainText';
import { READ_DESCRIPTORS } from '@/features/ai/server/readDescriptors';
import { dashboardHandlers } from '@/features/dashboard/handlers/dashboardHandlers';
import { edsHandlers } from '@/features/eds/handlers/edsHandlers';
import { meshHandlers } from '@/features/mesh/handlers/meshHandlers';

function row(tool: string) {
    return descriptorFor(tool);
}

describe('READ_DESCRIPTORS', () => {
    it('exposes get_project_urls as a no-arg read dispatching to getProjectUrls', () => {
        const d = row('get_project_urls');
        expect(d).toBeDefined();
        expect(d!.map).toBe(dashboardHandlers);
        expect(d!.type).toBe('getProjectUrls');
        expect(d!.confirm).toBeUndefined();
        expect(d!.inputSchema).toBeUndefined();
    });

    it('exposes get_store_structure as a no-arg read dispatching to edsHandlers', () => {
        const d = row('get_store_structure');
        expect(d).toBeDefined();
        expect(d!.map).toBe(edsHandlers);
        expect(d!.type).toBe('get-store-structure');
        // No inputSchema: the project is the only input, and it comes from state.
        expect(d!.inputSchema).toBeUndefined();
    });

    // Regression: check_mesh shipped with no inputSchema at all. The registration
    // loop then dispatches `{}`, the handler found no workspaceId and every single
    // invocation came back "Invalid workspace ID: must be a non-empty string" —
    // the tool was advertised to agents and could not work. workspaceId is
    // declared optional (the handler falls back to the current project's), so the
    // assertion that matters is that the key EXISTS and is not required.
    it('exposes check_mesh with an optional workspaceId, not a bare no-arg row', () => {
        const d = row('check_mesh');
        expect(d).toBeDefined();
        expect(d!.map).toBe(meshHandlers);
        expect(d!.type).toBe('check-api-mesh');
        expect(d!.inputSchema).toBeDefined();
        expect(d!.inputSchema!.workspaceId).toBeDefined();
        expect(d!.inputSchema!.workspaceId.isOptional()).toBe(true);
    });

    it('never confirm-gates a read row', () => {
        for (const d of READ_DESCRIPTORS) {
            expect(d.confirm).toBeUndefined();
        }
    });
});

// ─── response shaping (phase 2) ──────────────────────────────────────────────
//
// These four tools were 78% of everything the read-only surface returned,
// measured live against a real Data Installer on 2026-08-16. The prior comment
// in readDescriptors.ts said none of them needed shaping — correct arithmetic on
// FIXTURE data (40 rows), wrong against 1,099 live rows. Fixtures tell you the
// shape of a payload, never its volume.

describe('paged list reads default to an agent-sized page', () => {
    // The service's own default is 100 rows. An agent's first call is `{}`, so
    // that default is what it pays: get_datapack_activity returned 25,056 bytes.
    it.each(['find_datapacks', 'list_installed_datapacks', 'get_datapack_activity'])(
        '%s declares a limit default so `{}` is not "everything"',
        (tool) => {
            const schema = row(tool)!.inputSchema!;
            expect(schema.limit).toBeDefined();
            // The SDK parses args through this schema and passes parseResult.data
            // to the handler, so a zod default lands without any handler change.
            expect(schema.limit.parse(undefined)).toBe(20);
            // An explicit value must still win.
            expect(schema.limit.parse(5)).toBe(5);
        },
    );

    it('leaves skip optional — paging is opt-in, page size is not', () => {
        expect(row('find_datapacks')!.inputSchema!.skip.parse(undefined)).toBeUndefined();
    });
});

// Step-07 P1 (owner, 2026-11-14): an agent's first call lists every datapack, each with its source,
// as the four Show choices on the screen name them.
describe('find_datapacks lists every datapack by default, each with its source', () => {
    it('asks for colleagues\' and uncurated packs unless told not to', () => {
        const schema = row('find_datapacks')!.inputSchema!;
        expect(schema.includeCommunity.parse(undefined)).toBe(true);
        expect(schema.includeCommunity.parse(false)).toBe(false);
    });

    it.each([
        ['your own', { store: 'library', mine: true }, 'yours'],
        ['a Demo Builder pack, even one you uploaded', { store: 'library', team: true, mine: true }, 'demo-builder'],
        ['a colleague\'s', { store: 'library' }, 'community'],
        ['a Data Installer pack', { store: 'installer', shared: true }, 'data-installer'],
    ])('marks %s', (_what, fields, source) => {
        const res = { success: true as const, data: { items: [{ id: { name: 'p', version: 'main' }, ...fields }], count: 1 } };
        const out = JSON.parse(row('find_datapacks')!.shape!(res, {}));
        expect(out.items[0].source).toBe(source);
    });
});

describe('datapack list rows drop dashboard-only fields', () => {
    const shapeOf = (tool: string) => row(tool)!.shape!;
    const RESPONSE = {
        success: true as const,
        data: {
            items: [
                {
                    id: { name: 'bodea', version: 'main' },
                    displayName: 'Bodea',
                    art: { thumbnail: 'https://example.test/300/200' },
                    dataTypes: ['products', 'customers', 'orders'],
                },
            ],
            count: 1,
            total: 23,
            limit: 20,
            skip: 0,
        },
    };

    // find_datapacks also says where each row comes from (step-07 P1); a row with no store is the Data Installer's.
    it.each([
        ['find_datapacks', { source: 'data-installer' }],
        ['list_installed_datapacks', {}],
    ])(
        '%s drops art and collapses dataTypes to a count',
        (tool, extra) => {
            const out = JSON.parse(shapeOf(tool)(RESPONSE, {}));

            expect(out.items[0]).toEqual({
                id: { name: 'bodea', version: 'main' },
                displayName: 'Bodea',
                dataTypeCount: 3,
                ...extra,
            });
            // The envelope survives: without total/limit/skip an agent cannot
            // tell a full answer from a first page.
            expect(out).toMatchObject({ count: 1, total: 23, limit: 20, skip: 0 });
        },
    );

    it('passes an error response straight through rather than shaping it', () => {
        const out = shapeOf('find_datapacks')({ success: false, error: notYetPlain('service down') }, {});
        expect(out).toMatch(/service down/);
    });

    it('falls back to the default shape when there are no items', () => {
        const out = shapeOf('find_datapacks')({ success: true, data: { ok: true } }, {});
        expect(JSON.parse(out)).toEqual({ ok: true });
    });
});

describe('verify_ai_setup returns the verdict, not the whole inventory', () => {
    // Measured live: 19,856 bytes, of which status + checks — the thing the tool
    // is named for — were 170.
    const RESPONSE = {
        success: true as const,
        data: {
            status: 'ok',
            checks: [{ name: 'mcp', ok: true }],
            inventory: {
                skills: [{ name: 'a' }, { name: 'b' }],
                mcps: [{ name: 'demo-builder', tools: ['x', 'y', 'z'] }],
                sessionMcps: [],
            },
        },
    };

    it('collapses inventory to counts by default', () => {
        const out = JSON.parse(row('verify_ai_setup')!.shape!(RESPONSE, { inventory: 'counts' }));

        expect(out.status).toBe('ok');
        expect(out.checks).toEqual([{ name: 'mcp', ok: true }]);
        expect(out.inventory).toEqual({ skills: 2, mcps: 1, sessionMcps: 0 });
        expect(out.inventoryDetail).toMatch(/full/);
    });

    // The full listing is the runtime source of truth for which MCP servers a
    // project actually loads — that is how the audit established Playwright
    // exposes 23 tools, not the 66 its README lists. It must stay reachable.
    it('returns the complete inventory when asked for full', () => {
        const out = JSON.parse(row('verify_ai_setup')!.shape!(RESPONSE, { inventory: 'full' }));

        expect(out.inventory.skills).toHaveLength(2);
        expect(out.inventory.mcps[0].tools).toEqual(['x', 'y', 'z']);
        expect(out.inventoryDetail).toBeUndefined();
    });

    it('declares the inventory argument with a counts default', () => {
        expect(row('verify_ai_setup')!.inputSchema!.inventory.parse(undefined)).toBe('counts');
    });
});

describe('list_console_apis emits the group legend once, not per row', () => {
    // 46 rows carrying a {code,name} group object cost 2,584 bytes — 48% of the
    // response — to convey 6 distinct values.
    const RESPONSE = {
        success: true as const,
        data: {
            apis: [
                { code: 'A', name: 'Alpha', group: { code: 'g1', name: 'Group One' } },
                { code: 'B', name: 'Beta', group: { code: 'g1', name: 'Group One' } },
                { code: 'C', name: 'Gamma', group: { code: 'g2', name: 'Group Two' } },
            ],
            added: [],
        },
    };

    it('replaces the per-row group object with its code and adds a legend', () => {
        const out = JSON.parse(row('list_console_apis')!.shape!(RESPONSE, {}));

        expect(out.apis.map((a: { group: string }) => a.group)).toEqual(['g1', 'g1', 'g2']);
        expect(out.groups).toEqual({ g1: 'Group One', g2: 'Group Two' });
        // The names are still available — once each, not once per row.
        expect(JSON.stringify(out.apis)).not.toContain('Group One');
    });

    it('preserves the other row fields and the envelope', () => {
        const out = JSON.parse(row('list_console_apis')!.shape!(RESPONSE, {}));
        expect(out.apis[0]).toMatchObject({ code: 'A', name: 'Alpha' });
        expect(out.added).toStrictEqual([]);
    });
});

// The handler always accepted a componentId (the Manage APIs modal sends one), but
// the tool's schema did not declare it, so the SDK stripped it before the handler
// ran and an agent only ever saw the project's union (found live, 2026-09-21).
describe('list_console_apis takes an integration to scope to', () => {
    it('declares componentId, so it reaches the handler instead of being stripped', () => {
        const schema = z.object(row('list_console_apis')!.inputSchema ?? {});

        expect(schema.parse({ componentId: 'erp-integration' })).toEqual({
            componentId: 'erp-integration',
        });
    });
});

/**
 * The Runtime reads' bounds. A schema is the only validation an agent's arguments
 * get before the handler runs, so each bound is pinned from BOTH sides: a value
 * inside it parses, the first value outside it does not.
 */
describe('the Runtime reads bound their arguments', () => {
    const schemaFor = (tool: string) => z.object(row(tool)!.inputSchema ?? {});
    const ACTIVATION = { activationId: 'a'.repeat(32) };

    it.each([
        ['list_runtime_activations', {}],
        ['read_runtime_activation', ACTIVATION],
        ['list_runtime_packages', {}],
    ])('%s takes an integration id, and refuses an empty one', (tool, base) => {
        const schema = schemaFor(tool);

        expect(schema.parse({ ...base, componentId: 'erp-integration' })).toStrictEqual({
            ...base,
            componentId: 'erp-integration',
        });
        expect(schema.safeParse({ ...base, componentId: '' }).success).toBe(false);
    });

    it('list_runtime_activations takes a limit from 1 to 50', () => {
        const schema = schemaFor('list_runtime_activations');

        expect(schema.safeParse({ limit: 1 }).success).toBe(true);
        expect(schema.safeParse({ limit: 30 }).success).toBe(true);
        expect(schema.safeParse({ limit: 50 }).success).toBe(true);
        expect(schema.safeParse({ limit: 0 }).success).toBe(false);
        expect(schema.safeParse({ limit: 51 }).success).toBe(false);
    });

    it('list_runtime_activations takes any skip from zero up, to page past the limit', () => {
        const schema = schemaFor('list_runtime_activations');

        expect(schema.safeParse({ skip: 0 }).success).toBe(true);
        expect(schema.safeParse({ skip: 50 }).success).toBe(true);
        expect(schema.safeParse({ skip: -1 }).success).toBe(false);
    });
});

describe('list_ai_prompts indexes by default and fetches one in full', () => {
    // Two prompts were 4,848 bytes, 97% of it the bodies. Prompt text is
    // unbounded, so the index cannot carry it.
    const LONG = 'x'.repeat(500);
    const RESPONSE = {
        success: true as const,
        data: {
            aiPrompts: [
                { id: 'p1', title: 'Build carousel', pinned: true, prompt: LONG },
                { id: 'p2', title: 'Short one', prompt: 'brief' },
            ],
        },
    };
    const shape = () => row('list_ai_prompts')!.shape!;

    it('returns previews and sizes, not bodies', () => {
        const out = JSON.parse(shape()(RESPONSE, {}));

        expect(out.aiPrompts[0]).toEqual({
            id: 'p1',
            title: 'Build carousel',
            pinned: true,
            chars: 500,
            preview: `${'x'.repeat(100)}…`,
        });
        expect(JSON.stringify(out).length).toBeLessThan(600);
    });

    it('does not truncate a body already shorter than the preview', () => {
        const out = JSON.parse(shape()(RESPONSE, {}));
        expect(out.aiPrompts[1].preview).toBe('brief');
        expect(out.aiPrompts[1].preview).not.toContain('…');
    });

    // There is no get_ai_prompt tool, so the detail path is the only way to read
    // a body — trimming without it would strand the content.
    it('returns the full prompt when given a promptId', () => {
        const out = JSON.parse(shape()(RESPONSE, { promptId: 'p1' }));
        expect(out.prompt).toBe(LONG);
        expect(out.title).toBe('Build carousel');
    });

    it('names the recovery path for an unknown promptId', () => {
        const out = JSON.parse(shape()(RESPONSE, { promptId: 'nope' }));
        expect(out.error).toMatch(/Unknown promptId/);
        expect(out.hint).toMatch(/list_ai_prompts/);
    });

    it('declares promptId as optional so the index stays the default', () => {
        expect(row('list_ai_prompts')!.inputSchema!.promptId.parse(undefined)).toBeUndefined();
    });
});

describe('list_console_apis search', () => {
    const RESPONSE = {
        success: true as const,
        data: {
            apis: [
                { code: 'FireflyAPI', name: 'Firefly Services', group: { code: 'ff', name: 'Firefly' } },
                { code: 'AdobeAnalyticsSDK', name: 'Adobe Analytics', group: { code: 'mc', name: 'Experience Cloud' } },
            ],
        },
    };
    const shape = () => row('list_console_apis')!.shape!;

    it('filters on code, name or group and reports the unfiltered total', () => {
        const out = JSON.parse(shape()(RESPONSE, { search: 'firefly' }));
        expect(out.apis).toHaveLength(1);
        expect(out.apis[0].code).toBe('FireflyAPI');
        expect(out.matched).toBe(1);
        expect(out.totalUnfiltered).toBe(2);
    });

    it('is case-insensitive and matches the group code too', () => {
        expect(JSON.parse(shape()(RESPONSE, { search: 'MC' })).apis).toHaveLength(1);
    });

    it('returns everything and no search keys when no term is given', () => {
        const out = JSON.parse(shape()(RESPONSE, {}));
        expect(out.apis).toHaveLength(2);
        expect(out.matched).toBeUndefined();
        expect(out.totalUnfiltered).toBeUndefined();
    });
});

describe('probe_shared_demo', () => {
    it("answers the probe's result itself, not the {result} wrapper the dialog reads", () => {
        const result = { outcome: 'read', fullName: 'robin/isle5-demo', kind: 'eds' };
        expect(shaped('probe_shared_demo', { success: true, result })).toEqual(result);
    });

    it('answers a refusal as the default error line', () => {
        expect(shapeOf('probe_shared_demo')({ success: false, error: notYetPlain('owner and repo are required') }, {})).toBe(
            'Error: owner and repo are required',
        );
    });
});
