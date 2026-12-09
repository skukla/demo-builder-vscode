/**
 * Every tool's `needsAuth` is drawn from the real provider vocabulary, and the
 * per-provider totals only change deliberately.
 *
 * WHY THIS EXISTS, and it is not a tidiness rule. `needsAuth` tells an agent which
 * sign-in to offer before calling a tool. Get it wrong and the agent offers the wrong
 * one, or none — the commit that introduced the field says so itself: dropping a
 * second provider is "exactly the sign-in an agent would then fail to offer".
 *
 * Those 210 declarations were transcribed from `tests/sop/tool-auth-review.ledger.json`,
 * verified row by row against it, and then THE LEDGER WAS DELETED — on the argument
 * that "a field you can forget is a hole that opens quietly. The compiler asks every
 * row." That argument is right about PRESENCE and silent about CORRECTNESS. A required
 * field cannot be omitted; its VALUE can still be wrong, and after the ledger went
 * there was nothing left that knew the right answers.
 *
 * HOW IT WAS FOUND, because the method matters more than the fix. The mutation pilot
 * measures whether a change is CONSTRAINED by tests. `siteTools.ts` fell 57.33% ->
 * 54.43% with its mutant count unchanged — the same mutants, more of them surviving.
 * The six survivors were the six `needsAuth` lines that commit added. Nothing else
 * noticed: the suite was green, the compiler was satisfied, and coverage was flat.
 *
 * WHAT THIS DOES AND DOES NOT PROVE. It does NOT prove each tool asks for the sign-in
 * it truly needs — that judgement lived in the ledger and is not recoverable from the
 * source. It proves the weaker, checkable things: every declared provider is a real
 * one, and the totals do not move by accident. A mutant that empties `['dalive']` or
 * blanks it to `['']` now fails, which is precisely the drop that would strand an
 * agent.
 *
 * @see .claude/skills/mutation-test-pilot — the instrument that surfaced this
 * @see tests/sop/tool-catalog-gating.test.ts — same brace-independent derivation
 */

import { toolDeclarations } from './tool.testUtils';

/** The sign-ins the extension can actually offer. */
const PROVIDERS = new Set(['adobe', 'dalive', 'github', 'commerce']);

/**
 * Per-provider totals, pinned. Shrink or grow them deliberately — a diff here means
 * some tool's declared sign-ins changed, which is a product decision, not a refactor.
 */
const EXPECTED: Record<string, number> = {
    // 37 -> 35 and 19 -> 21 on 2026-09-12: list_dalive_sites and cleanup_dalive_site
    // build their DA.live operations on the DA.live session, the sign-in DA.live
    // accepts (the IMS token listed zero sites and was refused, measured live).
    // 35 -> 36 when develop added delete_adobe_workspace (merged 2026-09-15).
    // 36 -> 37 when develop added rename_adobe_project (picked 2026-09-21).
    // 37 -> 38 when develop added list_runtime_packages (picked 2026-09-21).
    // 38 -> 42 on 2026-09-24, develop merged into the ERP branch: the branch's
    // ERP, settings, update and runtime tools join develop's shared-demo tools.
    // 42 -> 43 on 2026-09-24: run_commerce_rest signs with the workspace credential,
    // which it can only fetch through the Adobe sign-in.
    // 43 -> 44 the same day: write_commerce_rest signs with the same credential.
    // 44 -> 46 the same day: list_runtime_activations and read_runtime_activation read a
    // Runtime namespace through the Console credential, like list_runtime_packages.
    // 47 -> 48 on 2026-09-25: check_setup_steps reads Commerce with the workspace credential.
    // 48 -> 49 on 2026-09-27: delete_undeclared_runtime_code reads and deletes in a Runtime
    // namespace through the Console credential, like list_runtime_packages.
    // 49 -> 50 on 2026-09-27: load_erp_demo_data reads Commerce with the workspace credential
    // and calls the ERP and its integration as the signed-in user.
    // 50 -> 51 on 2026-09-28: add_erp deploys another ERP into a workspace of its own (AB-16).
    // 51 -> 52 on 2026-09-29: set_erp_settings writes an ERP's own settings to the deployed
    // integration through the Adobe sign-in (AB-16j).
    // 52 -> 55 on 2026-10-02: set_erp_appearance, start_erp_downtime and end_erp_downtime
    // change the demo ERP through the Adobe sign-in, like set_erp_settings (AB-59).
    // 55 -> 56 on 2026-10-03: reset_project (was reset_eds_project) also resets a headless
    // project, whose mesh redeploy needs the Adobe sign-in.
    // 56 -> 58 on 2026-10-03: list_event_providers and delete_event_provider read and
    // delete a workspace's I/O event providers through the Adobe sign-in (AB-6).
    // 58 -> 62 on 2026-10-09: assign_erp_products, undo_erp_assignment,
    // add_erp_owner_to_attribute_sets and remove_erp_owner_from_attribute_sets read and write
    // Commerce with the workspace credential and read the ERPs' rules through the sign-in (AB-74).
    // 62 -> 65 on 2026-10-10: prepare_commerce_store, undo_commerce_store_preparation and
    // set_commerce_config read and write Commerce with the workspace credential (AB-77).
    // 65 -> 69 on 2026-10-27, merging feature/datapack-zip: save_datapack_zip, add_datapack_from_file,
    // delete_library_datapack and copy_library_datapack_to_installer (built 2026-10-01).
    // 69 -> 71 on 2026-10-29: preview_datapack_changes and save_store_changes_to_pack (datapack-engine step 05).
    // 71 -> 72 on 2026-10-29: rename_datapack renames a library pack through the sign-in (datapack-engine step 07).
    // 72 -> 74 on 2026-10-30: check_demo_data and clear_demo_data (datapack-engine step 10).
    // 74 -> 75 on 2026-10-30: share_datapack (owner's decision on sharing a library pack).
    // 75 -> 76 on 2026-11-02: mark_demo_builder_datapack marks a team pack through the sign-in (beta.153).
    // 76 -> 77 on 2026-11-06: verify_datapack_install reads the store with the project's credential.
    // 77 -> 78 on 2026-11-12: undo_last_save reads the library and writes the store (Phase 2).
    // 78 -> 79 on 2026-11-12: restore_datapack reads the library, checks and writes the store (Phase 3/5).
    // 79 -> 80 on 2026-11-13: clear_commerce_instance uninstalls datapacks and clears the instance's websites (step 06 C6).
    // 80 -> 79 on 2026-11-13: copy_library_datapack_to_installer removed (D7: agents get no Data
    // Installer destination, datapack-simplification Phase 8).
    // 79 -> 80 on 2026-11-14: update_datapack reads the library, checks and writes the store (step-07 U1).
    // 80 -> 81 on 2026-11-17: check_finish_setup checks the root category in the store through
    // the project's credential (PL-101).
    adobe: 81,
    // 21 -> 23 on 2026-09-30 (hotfix beta.149 merged): get_content_access and
    // set_content_reader read and write the DA.live org permissions sheet (EDS-22).
    // 23 -> 24 on 2026-10-03: create_project_from_file, the same creation as create_project.
    // 24 -> 26 on 2026-10-04: build_catalog_menu and remove_catalog_menu write, publish and
    // delete DA.live pages (EDS-24).
    // 26 -> 27 on 2026-10-04: copy_project, the same creation as create_project_from_file.
    // 27 -> 25 on 2026-10-05: build_catalog_menu and remove_catalog_menu removed — storefront
    // setup, reset and republish write the category pages now (EDS-24 redesign).
    // 25 -> 27 on 2026-10-05: check_category_pages and add_category_pages read, write and
    // publish DA.live pages for categories added after setup (EDS-27).
    // 27 -> 25 on 2026-10-22: check_category_pages and add_category_pages removed (EDS-61:
    // category pages come from the product page overlay, published by setup and first visits).
    // 24 -> 25 on 2026-12-03: remove_custom_block_library takes its blocks off the DA.live list (EDS-85).
    dalive: 26,
    // 10 -> 12 on 2026-09-12: forget_added_demo and change_demo_source (step 06
    // of the shareable-demo program) both read and write GitHub; 12 -> 14 the
    // same day for probe_shared_demo and add_shared_demo (step 07).
    // 14 -> 17 on 2026-09-13: get_demo_package_preview, save_demo_package and
    // remove_demo_package (step 09) read and write the SC's own storefront repository.
    // 17 -> 18 on 2026-09-13: export_demo_bundle reads the SC's own repository archive.
    // 18 -> 19 on 2026-10-03: create_project_from_file, likewise.
    // 20 -> 22 on 2026-10-04: build_catalog_menu and remove_catalog_menu publish through
    // Helix, which sends the GitHub token, and the build reads the repository for its block.
    // 22 -> 23 on 2026-10-04: copy_project, likewise.
    // 23 -> 21 on 2026-10-05: build_catalog_menu and remove_catalog_menu removed (EDS-24).
    // 21 -> 23 on 2026-10-05: check_category_pages and add_category_pages read the
    // repository for the block, and the add publishes through Helix (EDS-27).
    // 23 -> 25 on 2026-10-18: save_app_to_github and delete_app_github_repo create and
    // delete a repository on the SC's own account (AB-1c, the agent door).
    // 25 -> 26 on 2026-10-21: finish_storefront_update pushes the fixed update (EDS-57).
    // 26 -> 24 on 2026-10-22: check_category_pages and add_category_pages removed (EDS-61).
    // 23 -> 24 on 2026-11-17: check_finish_setup reads the storefront repository to compare
    // with the live site (PL-101).
    // 24 -> 25 on 2026-12-03: remove_custom_block_library takes its blocks out of the repository (EDS-85).
    github: 25,
    commerce: 2,
    // 45 -> 46 on 2026-09-14: edit_added_demo renames a card in a user setting,
    // and needs no sign-in.
    // 46 -> 50 on 2026-09-24, the same merge.
    // 50 -> 52 on 2026-09-24: get_erp_record and get_erp_order_trace declare
    // no sign-in the way get_erp_status does — the handler resolves the IMS
    // identity itself and answers a typed AUTH_REQUIRED when there is none.
    // 52 -> 54 on 2026-09-24: run_erp_rest and write_erp_rest declare like get_erp_status.
    // 54 -> 56 on 2026-09-25: get_setup_checklist and set_setup_step touch saved state only.
    // 56 -> 57 on 2026-09-29: get_erp_settings declares no sign-in like get_erp_status (AB-16j).
    // 57 -> 58 on 2026-10-27, the same merge: read_datapack_file reads a local file.
    // 58 -> 59 on 2026-11-05: build_datapack_from_export reads and writes local files only.
    // 59 -> 61 on 2026-11-17: get_finish_setup and set_finish_setup_step touch saved state only (PL-101).
    // 61 -> 62 on 2026-11-18: cancel_project_creation stops a running creation; no sign-in (PL-104 fix 14).
    // 63 -> 64 on 2026-11-19: continue_project_creation answers a paused creation; no sign-in (F307).
    // 64 -> 65 on 2026-11-23: list_blocks_needing_examples answers the recorded list signed out (EDS-71 4c).
    none: 65,
};

/**
 * 137 tools, and the counts above sum to 141 provider slots — a difference of FOUR,
 * which is exactly the four tools the original commit said needed two sign-ins each
 * (check_github_app, create_project, republish, and sync_content, removed 2026-10-23
 * when republish took its job, EDS-63). That arithmetic is the
 * cross-check: the derivation below reproduces both numbers from the source without
 * being told either.
 *
 * (An earlier draft pinned 84/26/10/4/78 from a raw `grep` of `needsAuth:` across the
 * files. That counts text, not declarations, and was roughly double. The CONTROL below
 * caught it — which is the argument for having one.)
 */
const EXPECTED_TOOLS = 191; // 190 -> 191 on 2026-12-08: read_page_history (EDS-126). 189 -> 190 on 2026-12-03: remove_custom_block_library (EDS-85). 188 -> 189 on 2026-11-23: list_blocks_needing_examples (EDS-71 step 4c). 187 -> 188 on 2026-11-19: continue_project_creation (F307). 186 -> 187 on 2026-11-19: report_demo_builder_issue (Report to Demo Builder). 185 -> 186 on 2026-11-18: cancel_project_creation (PL-104 fix 14). 182 -> 185 on 2026-11-17: the three Finish Setup tools (PL-101). 181 -> 182 on 2026-11-14: update_datapack (datapack-simplification step-07 U1). 182 -> 181 on 2026-11-13: copy_library_datapack_to_installer removed (D7, datapack-simplification Phase 8). 181 -> 182 on 2026-11-13: clear_commerce_instance (datapack-simplification step 06 C6). 180 -> 181 on 2026-11-12: restore_datapack. 179 -> 180 on 2026-11-12: undo_last_save. 178 -> 179 on 2026-11-06: verify_datapack_install. 177 -> 178 on 2026-11-05: build_datapack_from_export. 176 -> 177 on 2026-11-02: mark_demo_builder_datapack. 175 -> 176 on 2026-10-30: share_datapack. 173 -> 175 on 2026-10-30: check_demo_data and clear_demo_data (datapack-engine step 10). 172 -> 173 on 2026-10-29: rename_datapack (datapack-engine step 07). 170 -> 172 on 2026-10-29: preview_datapack_changes and save_store_changes_to_pack (datapack-engine step 05). 165 -> 170 on 2026-10-27: the five datapack file and library tools, merged from feature/datapack-zip (built 2026-10-01). 166 -> 165 on 2026-10-23: sync_content removed, its job now republish's (EDS-63). 168 -> 166 on 2026-10-22: check_category_pages and add_category_pages removed (EDS-61). 167 -> 168 on 2026-10-21: finish_storefront_update (EDS-57). 165 -> 167 on 2026-10-18: save_app_to_github and delete_app_github_repo (AB-1c). 162 -> 165 on 2026-10-10: the three AB-77 store-preparation tools. 158 -> 162 on 2026-10-09: the four AB-74 tools. Earlier: 138 -> 141 on 2026-09-25: the three demo setup checklist tools (AB-26x); 144 with add_erp (AB-16).
// 141 -> 142 on 2026-09-27: delete_undeclared_runtime_code.
// 142 -> 143 on 2026-09-27: load_erp_demo_data.
// 144 -> 146 on 2026-09-29: get_erp_settings and set_erp_settings (AB-16j).
// 144 -> 146 on 2026-09-30: the content-access pair (EDS-22, hotfix beta.149 merged).
// 148 -> 151 on 2026-10-02: the demo ERP's look and simulated downtime (AB-59).
// 151 -> 152 on 2026-10-03: create_project_from_file (reset_eds_project was renamed
// reset_project, which does not change the count).
// 152 -> 154 on 2026-10-03: list_event_providers and delete_event_provider (AB-6).
// 154 -> 155 on 2026-10-03: get_storefront_report (EDS-13f), which needs GitHub.
// 155 -> 157 on 2026-10-04: build_catalog_menu and remove_catalog_menu (EDS-24).
// 157 -> 158 on 2026-10-04: copy_project (PL-56f).
// 158 -> 156 on 2026-10-05: build_catalog_menu and remove_catalog_menu removed (EDS-24:
// the category pages are written by storefront setup, reset and republish, not a button).
// 156 -> 158 on 2026-10-05: check_category_pages and add_category_pages (EDS-27).
// 146 -> 149 on 2026-10-01: save_datapack_zip, read_datapack_file, add_datapack_from_file.
// 149 -> 150 the same day: delete_library_datapack.
// 150 -> 151 the same day: copy_library_datapack_to_installer.

interface Declaration {
    name: string;
    providers: string[] | null;
}

/** Each tool's declared sign-ins, read from its own declaration. */
function declarations(): Declaration[] {
    return toolDeclarations().map(({ name, body }) => {
        const m = /needsAuth:\s*(\[[^\]]*\]|false)/.exec(body);
        if (!m) return { name, providers: null };
        const raw = m[1];
        return {
            name,
            providers: raw === 'false' ? [] : [...raw.matchAll(/'([a-z]+)'/g)].map((p) => p[1]),
        };
    });
}

describe('every tool declares real sign-ins', () => {
    const decls = declarations();

    it('CONTROL: the derivation actually found the tool surface', () => {
        // A vocabulary check over an empty list passes trivially.
        expect(decls).toHaveLength(EXPECTED_TOOLS);
        expect(decls.some((d) => (d.providers ?? []).includes('adobe'))).toBe(true);
        expect(decls.some((d) => d.providers?.length === 0)).toBe(true);
    });

    it('every tool answers the question', () => {
        // The compiler already requires this; asserting it here means the DERIVATION
        // is sound too — a null means this file failed to read a declaration it should
        // have, which would silently shrink every count below.
        expect(decls.filter((d) => d.providers === null).map((d) => d.name)).toStrictEqual([]);
    });

    it('no tool names a sign-in the extension cannot offer', () => {
        const bad = decls
            .flatMap((d) => (d.providers ?? []).map((p) => ({ tool: d.name, provider: p })))
            .filter(({ provider }) => !PROVIDERS.has(provider));
        expect(bad).toStrictEqual([]);
    });

    it('each tool is declared exactly once', () => {
        // Two sites for one tool could disagree about its sign-ins, and the counts
        // below would quietly average the lie. Measured 2026-09-01: zero duplicates.
        const names = decls.map((d) => d.name);
        expect(names.length - new Set(names).size).toBe(0);
    });

    it('the per-provider totals match the pin', () => {
        const counts: Record<string, number> = {
            adobe: 0,
            dalive: 0,
            github: 0,
            commerce: 0,
            none: 0,
        };
        for (const d of decls) {
            const p = d.providers ?? [];
            if (p.length === 0) counts.none += 1;
            for (const one of p) if (one in counts) counts[one] += 1;
        }
        expect(counts).toEqual(EXPECTED);
    });
});
// 146 -> 148 on 2026-09-30, develop merged: both pairs above are in this branch.
