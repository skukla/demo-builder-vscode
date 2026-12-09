/**
 * Which websites a wipe covers, and what it must respect from every project on this machine
 * (datapack-engine step 10; datapack-simplification step 06). Every door into the wipe (the check
 * and the clearing) reads this before it plans.
 *
 * - **The websites**: for Clear Demo Data, every website the project uses, its install target's
 *   (`resolveInstallTarget`) and each of its install records' (`target.websiteCode`), the same reading
 *   every record reader takes. Clear Commerce Instance reads its own (`instanceClaims.ts`).
 * - **Another project using one of them is a warning, never a refusal** (P6-Q2, owner 2026-11-13: "The
 *   warning is an informational warning that should allow them to stop if they want and continue").
 *   "Uses" is read the same way as for this project: its install target's website, or a website one of
 *   its records names. Clear Commerce Instance warns of nothing here: its window names each website's
 *   projects itself (C4).
 * - **What any project's install records list on the chosen websites is left** (decision 5): another
 *   project's records whose website is one of the chosen ones; a record that names no website is read
 *   at its project's own (rule 3, as every record reader does); one whose website nothing says is
 *   kept, since it may be one of these. **This project's own records** are respected too, except,
 *   for the check, the record of the datapack the clearing uninstalls first (`asIfRemoved`, step 06
 *   C3) and the ones earlier datapacks left, which that uninstall finishes too (DI-40): the list is made
 *   as if they were already gone, and the clearing re-plans after its removal with whatever record is
 *   left (what the removal kept on purpose stays respected). A record no uninstall would read again kept
 *   what it lists in the store for good. One from another Commerce instance is no part of it.
 * - **What any project's records list of the instance-wide kinds is left, whatever its website**
 *   (owner, 2026-11-02): a company, catalog, group, attribute set or attribute belongs to no website,
 *   so another demo's pack may have made one these websites also use (`everyRecord`). The same for a
 *   website setting a datapack or the setup guide wrote (`settingsKept`): its undo puts it back.
 * - **Clear Commerce Instance** reads its own claims (`instanceClaims.ts`, step 06 C4): a project's
 *   records on the chosen websites stop being respected only when its datapack is uninstalled first.
 *
 * @module features/data-installer/services/demoDataWipe/wipeClaims
 */

import { type InstallRecord, type RecordFiles, readProjectRecords } from '../demoBuilderEngine/installRecord';
import { deriveImportInstance } from '../importInstance';
import { onAnotherInstance } from '../instanceKey';
import { isPack, projectWebsites } from './recordWebsites';
import { WipeScopeError } from './wipeReads';
import { settingsKeptBy, settingsPutBack } from './wipeRecorded';
import { type WipeScope, resolveWipeScope } from './wipeScope';
import { type WipeUnfinished, readWipeUnfinished } from './wipeUnfinished';
import { plain, plainAnd, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { resolveInstallTarget } from '@/features/data-installer/installTarget';
import type { Project } from '@/types/base';
import type { CommerceStoreStructure } from '@/types/commerceStore';
import type { DatapackId } from '@/types/datapack';

/** What a wipe must leave, from every project on this machine. */
export interface WipeRespects {
    /** Records on the chosen websites: what products, customers and the like go by. */
    records: InstallRecord[];
    /** Every record of every project, whatever its website: companies, catalogs, groups, sets and attributes are the instance's. */
    everyRecord: InstallRecord[];
    /** Website settings a datapack or the setup guide wrote, as `<website code>/<path>`. */
    settingsKept: Set<string>;
    /** What the last clearing of these same websites from this project could not finish. */
    unfinished?: WipeUnfinished;
}

/** The websites a wipe covers, and what it must leave. */
export interface WipeClaims {
    scope: WipeScope;
    /** Everything to respect, this project's records included. */
    respects: WipeRespects;
    /** Another local project uses one of these websites: the sentence naming it (Clear Demo Data's). */
    warning?: PlainText;
    /**
     * The records dropped for `asIfRemoved`, when the project has them: the clearing uninstalls them
     * first. `setBack` is each website setting they wrote, which that removal puts back.
     */
    removing?: { setBack: string[] };
}

/** How the claims are read: for the check, as if the datapack named were already uninstalled. */
export interface ClaimsOptions {
    asIfRemoved?: DatapackId;
    /**
     * The websites the list the SC saw covered: the re-plan after the datapack's removal holds to
     * them, though the removed record no longer names its website.
     */
    websites?: readonly string[];
}


/** The websites Clear Demo Data covers: those the list shown covered, else every one the project uses. */
function websitesOf(project: Project, own: readonly InstallRecord[], shown?: readonly string[]): string[] {
    if (shown) return [...shown];
    const websites = projectWebsites(project, own);
    if (websites.length === 0) throw new WipeScopeError(plain('This project records no website to clear.'));
    return websites;
}

/** Of another project's records, those that list things on the chosen websites, or may. */
function recordsOnWebsites(records: readonly InstallRecord[], other: Project, websiteCodes: ReadonlySet<string>): InstallRecord[] {
    const own = resolveInstallTarget(other)?.websiteCode;
    return records.filter((record) => {
        const website = record.target?.websiteCode ?? own;
        return website === undefined || websiteCodes.has(website);
    });
}

/** "The project Tailspin also uses the website Tailspin. Clearing it also removes …" */
function warningOf(users: readonly Project[], websites: readonly string[]): PlainText | undefined {
    if (users.length === 0) return undefined;
    const projects = plainAnd(users.map((user) => plainName(getProjectDisplayName(user))));
    const sites = plainAnd(websites.map(plainName));
    const who = users.length === 1
        ? plainLine`The project ${projects} also uses`
        : plainLine`The projects ${projects} also use`;
    const where = websites.length === 1 ? plainLine`the website ${sites}.` : plainLine`the websites ${sites}.`;
    const what = websites.length === 1 ? plain('Clearing it') : plain('Clearing them');
    const whose = users.length === 1 ? plain('that project') : plain('those projects');
    return plainLine`${who} ${where} ${what} also removes what was added there by hand for ${whose}.`;
}

/** What every other project lists: its records on these websites, all of its records, and the settings it wrote. */
interface OthersRead {
    records: InstallRecord[];
    everyRecord: InstallRecord[];
    settingsKept: Set<string>;
    /** Each other project using a chosen website, with the chosen websites it uses. */
    users: Array<{ project: Project; websites: string[] }>;
}

async function readOthers(files: RecordFiles, project: Project, others: readonly Project[], websites: ReadonlySet<string>): Promise<OthersRead> {
    const read: OthersRead = { records: [], everyRecord: [], settingsKept: new Set(), users: [] };
    for (const other of others.filter((o) => o.path !== project.path)) {
        const theirs = await readProjectRecords(files, other.path);
        read.records.push(...recordsOnWebsites(theirs, other, websites));
        read.everyRecord.push(...theirs);
        settingsKeptBy(other, theirs).forEach((key) => read.settingsKept.add(key));
        const using = projectWebsites(other, theirs).filter((code) => websites.has(code));
        if (using.length > 0) read.users.push({ project: other, websites: using });
    }
    return read;
}

/**
 * The websites a clearing from `project` covers, and what it must respect.
 *
 * @param others - every other project on this machine (`loadOtherProjects`); `project` itself is skipped if listed
 * @param options.asIfRemoved - the datapack the clearing uninstalls first, whose record the check drops
 * @throws InstallRecordError when a record cannot be read: a wipe that ignored it could delete what it lists
 * @throws WipeScopeError when a website the project uses is no longer in the store, or it records none
 */
export async function readWipeClaims(files: RecordFiles, project: Project, others: readonly Project[], structure: CommerceStoreStructure, options: ClaimsOptions = {}): Promise<WipeClaims> {
    const all = await readProjectRecords(files, project.path);
    // A datapack the service installed has no record, so no removal runs that would finish the others.
    const removed = options.asIfRemoved !== undefined && all.some((r) => isPack(r, options.asIfRemoved));
    const instance = deriveImportInstance(project.componentConfigs);
    const dropped = removed ? all.filter((r) => !onAnotherInstance(r.instance, instance)) : [];
    const own = all.filter((r) => !dropped.includes(r));
    const scope = resolveWipeScope(structure, websitesOf(project, all, options.websites));
    const theirs = await readOthers(files, project, others, new Set(scope.websites.map((w) => w.code)));
    const note = await readWipeUnfinished(files, project.path);
    const unfinished = note?.scopeKey === scope.key ? { unfinished: note } : {};
    const settingsKept = new Set([...settingsKeptBy(project, own), ...theirs.settingsKept]);
    const respects = { records: [...own, ...theirs.records], everyRecord: [...own, ...theirs.everyRecord], settingsKept, ...unfinished };
    const shared = [...new Set(theirs.users.flatMap((u) => u.websites))].sort();
    // By name, as the Admin shows them (owner, 2026-11-15).
    const nameOf = (code: string): string => scope.websites.find((w) => w.code === code)?.name || code;
    const warning = warningOf(theirs.users.map((u) => u.project), shared.map(nameOf));
    const setBack = settingsPutBack(project, dropped, scope.websites.map((w) => w.code));
    const removing = dropped.length > 0 ? { removing: { setBack } } : {};
    return { scope, respects, ...(warning ? { warning } : {}), ...removing };
}
