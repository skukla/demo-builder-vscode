/**
 * The facts an agent acts on, in the Data Installer tools' descriptions.
 *
 * A description is how an agent finds a tool and learns how to call it, so some of its words are
 * instructions: the tool to call next, the precondition to meet, the code a refusal answers with,
 * the field an answer carries, the question to ask the user first. Those are pinned here, one fact
 * at a time, with `toContain`. The prose around them is not: rewording it is not a defect.
 */

import { DATA_INSTALLER_DESCRIPTORS } from '@/features/ai/server/dataInstallerDescriptors';
import { AGENT_PAGE_SIZE } from '@/features/ai/server/projectors';
import { PICKABLE_KINDS, PICK_FIELDS } from '@/features/data-installer/pickableKinds';

const row = (tool: string) => {
    const found = DATA_INSTALLER_DESCRIPTORS.find((d) => d.tool === tool);
    if (!found) throw new Error(`no row ${tool}`);
    return found;
};
const fieldText = (tool: string, field: string) => row(tool).inputSchema?.[field]?.description ?? '';

/** Per tool: the next tool it points to, the codes and fields it answers, and the asks. */
const TOOL_FACTS: Record<string, string[]> = {
    get_datapack_import_target: ['installFailed', 'install it again with install_datapack'],
    list_datapack_import_scopes: ['An empty list is normal'],
    get_datapack_import_status: [
        'call it with waitSeconds 45 while outcome is watching',
        'ask for more with skippedFrom',
        'as verify_datapack_install answers it',
        'check.verdict "differs"',
    ],
    list_datapack_export_items: [
        'totalCount reports how many exist',
        'excludedCount',
        'inPackCount',
        'Send only dataType',
        PICKABLE_KINDS.join(', '),
    ],
    validate_datapack_import: ['Run this before install_datapack', 'valid:false'],
    preview_datapack_changes: ['installsWith', 'Writes nothing', 'installed:false', 'save_store_changes_to_pack would take'],
    verify_datapack_install: [
        'verdict (matches or differs)',
        'a match that compared nothing is no proof',
        'Run it after install_datapack succeeds',
    ],
    save_store_changes_to_pack: [
        'kept for undo_last_save',
        'data.needsName',
        'saveAs.displayName',
        'refused with selections or wholeKinds',
        'Nothing in Commerce changes',
    ],
    check_demo_data: [
        'clear_demo_data uninstalls it first',
        'data.token, which clear_demo_data needs',
        'data.unread',
        'data.warning',
        'Writes nothing',
        'its token starting instance-',
    ],
    clear_demo_data: [
        'Cannot be undone',
        "Show the user check_demo_data's list and ask first",
        'Needs the token from that check',
        'call check_demo_data again',
    ],
    clear_commerce_instance: ['understood:true', 'Needs the token from that instance check', 'run the instance check again'],
    install_datapack: [
        'Returns an activationId',
        'call get_datapack_import_status with waitSeconds 45',
        'Validate first',
        'preview_datapack_changes',
        'ADDED_NEED_ANSWER',
        'Ask the user',
    ],
    uninstall_datapack: [
        'Cannot be undone',
        'follow with get_datapack_import_status',
        'code ADDED_NEED_ANSWER',
        'check_demo_data then',
        'clear_demo_data clears',
        'preview_datapack_changes shows them beforehand',
    ],
    undo_last_save: ['not a Demo Builder datapack', 'follow with get_datapack_import_status', 'Ask the user first'],
    restore_datapack: [
        "update_datapack's",
        "to:'lastSaved'",
        'data.asks',
        'CHANGES_NEED_ANSWER',
        'data.upToDate',
        'Ask the user first, naming the point',
    ],
    update_datapack: ['data.upToDate', 'data.movesTo', 'follow with get_datapack_import_status', 'Ask the user first'],
    create_datapack: ['save_store_changes_to_pack', 'aco:true', 'refused in this release'],
    save_datapack_zip: ['<pack>-settings', 'settingsLayerNote'],
    build_datapack_from_export: [
        'save_datapack_zip makes one',
        'leftOutAttributes',
        'unmatchedOptions',
        'Load it with add_datapack_from_file',
    ],
    read_datapack_file: ['without writing anything', 'Run before add_datapack_from_file'],
    add_datapack_from_file: ['then install_datapack', 'does not install anything into Commerce'],
    delete_library_datapack: [
        'Cannot be undone',
        'send everyVersion:true and no version',
        '`sharedInFile`',
        '`settingsLayerDeleted: true`',
    ],
    rename_datapack: ['from find_datapacks, never changes'],
    share_datapack: ['Ask the user first', 'packNote'],
    mark_demo_builder_datapack: ['demoBuilder:false is refused', 'share_datapack does that', 'Ask the user first'],
};

describe('what each tool tells an agent to do', () => {
    it.each(Object.entries(TOOL_FACTS))('%s', (tool, facts) => {
        const { description } = row(tool);
        for (const fact of facts) expect(description).toContain(fact);
    });
});

/** Per tool and field: where its value comes from, and the rule it is held to. */
const FIELD_FACTS: Array<[string, string, string]> = [
    ['validate_datapack_import', 'datapackName', 'find_datapacks'],
    ['validate_datapack_import', 'version', 'there is no "latest"'],
    ['validate_datapack_import', 'commerceInstance', 'get_datapack_import_target'],
    ['validate_datapack_import', 'commerceInstance', 'never defaulted'],
    ['validate_datapack_import', 'dataTypes', 'list_datapack_data_types'],
    ['validate_datapack_import', 'websiteCode', 'get_datapack_import_target'],
    ['validate_datapack_import', 'storeCode', 'list_datapack_import_scopes'],
    ['validate_datapack_import', 'source', 'installer (default) or library'],
    ['install_datapack', 'waitSeconds', 'at most 45'],
    ['get_datapack_import_status', 'skippedFrom', 'default 0'],
    ['list_datapack_export_items', 'limit', `default ${AGENT_PAGE_SIZE}`],
    ['list_datapack_export_items', 'source', 'installer or library'],
    ['save_store_changes_to_pack', 'selections', 'list_datapack_export_items'],
    ['save_store_changes_to_pack', 'wholeKinds', 'refused with one'],
    ['save_store_changes_to_pack', 'version', 'required with datapackName'],
    ['clear_demo_data', 'token', "check_demo_data's token"],
    ['clear_commerce_instance', 'token', 'check_demo_data called with website codes'],
    ['create_datapack', 'confirmName', 'Must equal datapackName exactly'],
    ['create_datapack', 'datapackName', 'with aco only'],
    ['create_datapack', 'aco', 'Refused in this release'],
    ['undo_last_save', 'datapackName', 'find_datapacks'],
    ['restore_datapack', 'datapackName', 'get_datapack_import_target'],
    ['update_datapack', 'datapackName', 'get_datapack_import_target'],
    ['save_datapack_zip', 'source', 'default installer'],
    ['save_datapack_zip', 'dataTypes', 'get_datapack lists them'],
    ['add_datapack_from_file', 'saveAs', 'Never with update'],
    ['delete_library_datapack', 'version', 'omit with everyVersion'],
    ['delete_library_datapack', 'keepSettingsLayer', 'add_datapack_from_file'],
    ['mark_demo_builder_datapack', 'demoBuilder', 'false is refused for agents'],
];

describe('what each field tells an agent to send', () => {
    it.each(FIELD_FACTS)('%s.%s says %s', (tool, field, fact) => {
        expect(fieldText(tool, field)).toContain(fact);
    });

    // The selections field names each kind's id field: the key a pick must use.
    it('names the id field each pickable kind is picked by', () => {
        const text = fieldText('save_store_changes_to_pack', 'selections');
        for (const kind of PICKABLE_KINDS) expect(text).toContain(`${kind} by ${PICK_FIELDS[kind]}`);
    });
});
