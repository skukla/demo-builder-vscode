/**
 * The Updates modal's rows (PL-80): one check as the SC reads it, and the ticked rows back
 * as the selection to apply.
 *
 * A row's id is its kind and its place in that kind's list in the check
 * (`blockLibrary:2`), so it leads back to exactly the entry it was made from, and only
 * within that check: the extension keeps the check the screen was shown and applies the
 * ids against it. When it no longer has that check, `matchFresh` finds the rows in a new
 * one by what they say.
 *
 * Everything that can be applied from here starts ticked, except an integration pair:
 * applying one redeploys it to the live Adobe workspace and nothing asks first, so the
 * tick is the SC's confirmation and starts off (owner, 2026-10-20). A pair in another
 * Adobe org cannot be applied from here at all (the guard chain refuses it), so it is
 * shown unticked and locked, and `selectionsForIds` leaves it out even if its id comes
 * back.
 *
 * A colleague's storefront whose source demo was reset since it was last taken also starts
 * unticked, saying so: its "changes" are the reset, and applying it replaces the storefront
 * (owner, 2026-11-03).
 *
 * @module features/updates/services/pendingUpdateRows
 */

import { OTHER_ORG_NOTE } from './integrationUpdates';
import type { UpdateSelections } from './updateSelections';
import { PROJECT_SELECTION_KINDS, type ProjectSelectionKind } from './updateSelectionsByProject';
import { getTemplateSource } from './updateSources';
import { COMPONENT_IDS } from '@/core/constants';
import { plainLine, type PlainText } from '@/core/utils/plainText';
import { getProjectDisplayName } from '@/core/utils/projectDisplayName';
import { extractEdsMetadata } from '@/features/eds/services/resourceCleanupHelpers';
import { getBrandStackSummary } from '@/features/projects-dashboard/utils/componentSummaryUtils';
import type { Project } from '@/types/base';
import type {
    PendingUpdateGroup,
    PendingUpdateKind,
    PendingUpdateRow,
} from '@/types/pendingUpdates';

/** The extension's own update, when there is one. */
interface ExtensionUpdateSummary {
    current: string;
    latest: string;
}

const EXTENSION_GROUP: PendingUpdateGroup = { key: 'extension', title: 'Demo Builder' };
const FORKS_GROUP: PendingUpdateGroup = { key: 'forks', title: 'Template Repositories' };
const EXTENSION_ID = 'extension';
const LOCKED_OTHER_ORG = plainLine`This project ${OTHER_ORG_NOTE}`;
/**
 * What a version without a number of its own says. Not "N commits behind": a commit count
 * is the developer's measure, and tells an SC nothing they would act on (owner, 2026-10-20).
 */
const NEWER = 'Newer version';
/** A pair's new versions. One release needs no name: the row's label already says what it is. */
function pairVersions(releases?: Array<{ name: string; version: string }>): string | undefined {
    if (!releases?.length) return undefined;
    if (releases.length === 1) return `Version ${releases[0].version}`;
    return releases.map((r) => `${r.name} ${r.version}`).join(', ');
}

/**
 * What a row with no version to name says: nothing, its name alone. "Newer version" tells the SC
 * nothing (owner, 2026-10-20), and that it reaches the live site is the window's one sentence, not
 * every row's (`updatesLiveSite`, owner, 2026-11-05).
 */
const NO_DETAIL = '';

/** A colleague's demo that was reset since this storefront took from it. */
export const SOURCE_RESET_DETAIL = 'Source was reset. Replaces this storefront.';

/** `ticked: false` is a row that waits for the SC's tick; a locked row is never ticked. */
type RowText = Pick<PendingUpdateRow, 'label' | 'detail'> & { lockedReason?: PlainText; ticked?: false };

/** Each project kind's words for one of its entries. */
const PROJECT_KINDS: { [K in ProjectSelectionKind]: (entry: UpdateSelections[K][number]) => RowText } = {
    template: (t) =>
        t.sourceReset
            ? // Waits for the SC's tick, saying why (owner, 2026-11-03): a reset source replaces the storefront.
              { label: templateLabel(t.project), detail: SOURCE_RESET_DETAIL, ticked: false }
            : {
                  label: templateLabel(t.project),
                  detail: t.version ? `Version ${t.version}` : NO_DETAIL,
              },
    // Adobe's half of a colleague's storefront, to the version our daily gate tested (EDS-56).
    boilerplate: () => ({ label: 'Adobe boilerplate', detail: 'Verified version' }),
    // A clash kept to fix with AI (EDS-57): applying it checks the fix and pushes it.
    finish: (f) => ({
        label: f.clash.track === 'boilerplate' ? 'Finish the Adobe boilerplate update' : `Finish: ${templateLabel(f.project)}`,
        detail: 'Kept to fix with AI',
    }),
    component: (c) => ({
        label: c.project.componentInstances?.[c.componentId]?.name ?? c.componentId,
        detail: c.currentVersion
            ? `${c.currentVersion} → ${c.latestVersion}`
            : `Version ${c.latestVersion}`,
    }),
    adobeMcp: (a) => ({
        label: 'Adobe MCP',
        detail: a.currentVersion
            ? `${a.currentVersion} → ${a.latestVersion}`
            : `Version ${a.latestVersion}`,
    }),
    blockLibrary: (b) => ({
        label: b.library.name,
        detail: b.version ? `Version ${b.version}` : NO_DETAIL,
    }),
    blockLibraryInstall: (b) => ({ label: b.library.name, detail: 'Install' }),
    integration: (p) => ({
        label: p.label,
        detail: `${pairVersions(p.releases) ?? NEWER}. Redeploys to Adobe`,
        ticked: false,
        ...(p.otherOrg ? { lockedReason: LOCKED_OTHER_ORG } : {}),
    }),
};

/**
 * What the template row is. A storefront following our patches repo's tested pointer gets
 * Adobe's template; any other follows its source repository's branch, which for an added
 * demo is a colleague's, so the row says whose (owner, 2026-10-20: two different updates
 * both read "EDS template"). Mirrors the checker's split (`templateUpdateChecker.ts`).
 */
function templateLabel(project: Project): string {
    const source = colleagueSource(project);
    return source ? `Changes from ${source}` : 'EDS template';
}

/** The colleague's repository a storefront's template follows, as `owner/repo`; none for ours. */
function colleagueSource(project: Project): string | undefined {
    const metadata = project.componentInstances?.[COMPONENT_IDS.EDS_STOREFRONT]?.metadata;
    const source = getTemplateSource(project);
    return metadata?.lkgSource || !source ? undefined : `${source.owner}/${source.repo}`;
}

/**
 * A storefront update named in a sentence, as its row names it: "Adobe boilerplate update",
 * "EDS template update", "update with changes from org-e/tailspin". For what is said after
 * the row has gone, such as the notification when the SC's AI finishes a fix (EDS-56).
 *
 * @param project - the project the update is for
 * @param track - which of its storefront updates
 * @returns the update's name, lowercase but for proper names
 */
export function storefrontUpdateName(project: Project, track: 'template' | 'boilerplate'): string {
    if (track === 'boilerplate') return 'Adobe boilerplate update';
    const source = colleagueSource(project);
    return source ? `update with changes from ${source}` : 'EDS template update';
}

/**
 * The rows for one check, in the order they apply (owner, 2026-10-21): the template
 * repositories first, since a project's template update reads from them; then the open
 * project and the other projects by display name, each one's rows in the order its kinds
 * apply (`PROJECT_SELECTION_KINDS`); and Demo Builder last, since its update ends by
 * offering a reload. It listed Demo Builder first and the repositories last until then.
 *
 * @param selections - the check, from `computeUpdateSelections`
 * @param extension - the extension's own update, when there is one
 * @param currentProjectPath - the open project's path, listed first among the projects
 * @returns the rows, in the order they are drawn
 */
export function toPendingUpdateRows(
    selections: UpdateSelections,
    extension: ExtensionUpdateSummary | undefined,
    currentProjectPath: string | undefined,
): PendingUpdateRow[] {
    const rows: PendingUpdateRow[] = selections.forkSync.map((f, i) =>
        row(`forkSync:${i}`, 'forkSync', FORKS_GROUP, {
            label: `${f.owner}/${f.repo}`,
            detail: f.parentFullName ? `${NEWER} from ${f.parentFullName}` : NEWER,
        }),
    );
    rows.push(...sortedByProject(projectRows(selections), currentProjectPath));
    if (extension) {
        rows.push(
            row(EXTENSION_ID, 'extension', EXTENSION_GROUP, {
                label: 'Demo Builder extension',
                detail: `${extension.current} → ${extension.latest}`,
            }),
        );
    }
    return rows;
}

/** A project's heading: its name, and the line Reset Selected draws under it (F50). */
function projectGroup(project: Project): PendingUpdateGroup {
    const detail = extractEdsMetadata(project)?.githubRepo ?? getBrandStackSummary(project);
    return { key: project.path, title: getProjectDisplayName(project), ...(detail ? { detail } : {}) };
}

function projectRows(selections: UpdateSelections): Array<PendingUpdateRow & { project: Project }> {
    return PROJECT_SELECTION_KINDS.flatMap((kind) =>
        (selections[kind] as Array<{ project: Project }>).map((entry, i) => {
            const words = (PROJECT_KINDS[kind] as (e: unknown) => RowText)(entry);
            const group = projectGroup(entry.project);
            return { ...row(`${kind}:${i}`, kind, group, words), project: entry.project };
        }),
    );
}

/** Open project first, then by display name; within a project, the kind order holds. */
function sortedByProject(
    rows: Array<PendingUpdateRow & { project: Project }>,
    currentProjectPath: string | undefined,
): PendingUpdateRow[] {
    const rank = (r: PendingUpdateRow) => (r.group.key === currentProjectPath ? 0 : 1);
    return rows
        .map((r, order) => ({ r, order }))
        .sort(
            (a, b) =>
                rank(a.r) - rank(b.r) ||
                a.r.group.title.localeCompare(b.r.group.title) ||
                a.order - b.order,
        )
        .map(({ r: { project: _project, ...rest } }) => rest);
}

function row(
    id: string,
    kind: PendingUpdateKind,
    group: PendingUpdateGroup,
    text: RowText,
): PendingUpdateRow {
    return { id, kind, group, ...text, ticked: text.ticked ?? !text.lockedReason };
}

/**
 * The selection a set of ticked ids applies, against the check the rows came from.
 *
 * @param selections - the same check `toPendingUpdateRows` was given
 * @param ids - the ids the SC left ticked
 * @returns the entries to apply, and whether the extension update was ticked; a locked
 *   row and an unknown id select nothing
 */
export function selectionsForIds(
    selections: UpdateSelections,
    ids: string[],
): { selections: UpdateSelections; extension: boolean } {
    const wanted = new Set(ids);
    const pick = <T>(
        kind: PendingUpdateKind,
        list: T[],
        allowed: (entry: T) => boolean = () => true,
    ): T[] => list.filter((entry, i) => wanted.has(`${kind}:${i}`) && allowed(entry));
    return {
        extension: wanted.has(EXTENSION_ID),
        selections: {
            forkSync: pick('forkSync', selections.forkSync),
            template: pick('template', selections.template),
            boilerplate: pick('boilerplate', selections.boilerplate),
            finish: pick('finish', selections.finish),
            component: pick('component', selections.component),
            adobeMcp: pick('adobeMcp', selections.adobeMcp),
            blockLibrary: pick('blockLibrary', selections.blockLibrary),
            blockLibraryInstall: pick('blockLibraryInstall', selections.blockLibraryInstall),
            integration: pick('integration', selections.integration, (p) => !p.otherOrg),
        },
    };
}

/**
 * Each selection entry's row id, by the entry itself: how a run, which reports entries,
 * names the rows it is working on.
 *
 * @param selections - the check the rows were made from
 * @returns the row id of every entry in it
 */
export function rowIdsOf(selections: UpdateSelections): Map<object, string> {
    const ids = new Map<object, string>();
    for (const kind of Object.keys(selections) as Array<keyof UpdateSelections>) {
        (selections[kind] as object[]).forEach((entry, i) => ids.set(entry, `${kind}:${i}`));
    }
    return ids;
}

/**
 * What a row is across two checks. Its id is only its place in one check, so a fresh
 * check is matched by where the row sits, what it updates and what it is called.
 */
function sameUpdate(row: PendingUpdateRow): string {
    return JSON.stringify([row.group.key, row.kind, row.label]);
}

/** A row the SC ticked that a fresh check no longer lists as the SC saw it. */
export interface GoneRow {
    row: PendingUpdateRow;
    /** `newer`: listed with other words, a newer version; `applied`: not listed at all. */
    why: 'newer' | 'applied';
}

/**
 * The SC's ticked rows in a fresh check, for when the check they were shown is gone. A
 * fresh row with the same words is the update the SC ticked, so the SC agreed to exactly
 * it. One listed with other words (a new version number) is not, and one not listed at
 * all has been applied since.
 *
 * @param ticked - the rows the SC ticked, as the screen showed them
 * @param fresh - the rows of a check made now
 * @returns each matched fresh row's id with the id the screen knows it by, and the rest
 */
export function matchFresh(
    ticked: PendingUpdateRow[],
    fresh: PendingUpdateRow[],
): { shownIdOf: Map<string, string>; gone: GoneRow[] } {
    const exact = (row: PendingUpdateRow) => JSON.stringify([sameUpdate(row), row.detail]);
    const unclaimed = fresh.filter((row) => !row.lockedReason);
    const shownIdOf = new Map<string, string>();
    const gone: GoneRow[] = [];
    for (const row of ticked) {
        const at = unclaimed.findIndex((candidate) => exact(candidate) === exact(row));
        if (at >= 0) {
            shownIdOf.set(unclaimed[at].id, row.id);
            unclaimed.splice(at, 1);
            continue;
        }
        const newer = fresh.some((candidate) => sameUpdate(candidate) === sameUpdate(row));
        gone.push({ row, why: newer ? 'newer' : 'applied' });
    }
    return { shownIdOf, gone };
}

/**
 * The rows the SC left unticked, never a locked one, that a fresh check still lists
 * (owner, 2026-10-22). A ticked row that did not apply is not counted: its own row
 * already says why.
 *
 * @param listed - the rows the SC was shown
 * @param appliedIds - the ids the SC left ticked
 * @param fresh - the rows of a check made after the run
 * @returns how many of the unticked rows are still waiting
 */
export function stillWaitingCount(
    listed: PendingUpdateRow[],
    appliedIds: string[],
    fresh: PendingUpdateRow[],
): number {
    const waiting = new Set(fresh.map(sameUpdate));
    return untickedRows(listed, appliedIds).filter((row) => waiting.has(sameUpdate(row))).length;
}

/**
 * The rows the SC could have ticked and did not.
 *
 * @param listed - the rows the SC was shown
 * @param appliedIds - the ids the SC left ticked
 * @returns the unticked rows that are not locked
 */
export function untickedRows(listed: PendingUpdateRow[], appliedIds: string[]): PendingUpdateRow[] {
    const applied = new Set(appliedIds);
    return listed.filter((row) => !row.lockedReason && !applied.has(row.id));
}
