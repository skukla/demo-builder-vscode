/**
 * WRITTEN copy for every alert an agent's work raises.
 *
 * Not derived. Four attempts on 2026-08-24/25 built this text out of the tool's
 * name and its agent-facing description — first sentence, asides stripped, keys
 * relabelled, acronyms fixed. Each pass was a real improvement and each produced
 * something a producer still should not have been shown, because the source
 * string is written for an agent and no transform changes who it was written for:
 *
 *     Open one of the CURRENT project's URLs in the browser.   (shouting)
 *     Deploy (or redeploy — idempotent) …                      (developer word)
 *     Target: liveSite                                         (raw enum value)
 *
 * So the copy is authored here, per tool, addressed to the person answering.
 *
 * THE RULES THE TEXT FOLLOWS
 *
 * - `action` completes "Agent: ___?" — a verb phrase, no trailing period.
 * - `consequence` is ONE plain sentence saying what changes. It is not a
 *   description of the tool. The reader has already decided they want the thing;
 *   they are deciding whether they want it NOW, to THIS.
 * - Name the blast radius when it is wide: irreversible, shared, public, costs
 *   money, affects another person. That is the half every mechanical rule got
 *   wrong, because "(irreversible)" and "(select_org first)" look identical to a
 *   regex.
 * - No tool names, no field names, no protocol tokens, no emphasis caps.
 *
 * A tool with no entry raises no dialog at all — membership here IS the gate.
 *
 * ## The dialog answers ONE question
 *
 * "Am I allowed to do this?" is a decision, not a record. Three lines make the
 * decision — what happens, what it costs, and WHICH ONE — and nothing else
 * belongs in a modal that interrupts someone. An earlier version printed every
 * scalar argument the schema declared, in declaration order, so deleting an
 * Adobe project led with a 19-digit id and pushed the project's name to second
 * place. Nobody can check an id; everybody can check a name.
 *
 * The audit-trail argument for printing everything does not survive the fact
 * that the audit trail already exists somewhere better: the debug log records
 * every call's argument keys, and the evaluation recorder holds the full trace.
 * Neither interrupts anyone, and a modal that is hard to read gets clicked
 * through — which defeats the gate completely.
 *
 * @module features/ai/server/agentAlertCopy
 */

import { packageSourceSite, sourceSiteWords } from './packageSourceSite';
import { plain, plainLine, plainLines, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import { holderLine } from '@/features/data-installer/holderWords';
import { type ShownProject, shownClearFor } from '@/features/data-installer/services/demoDataWipe/shownClears';
import { newestForAgent } from '@/features/data-installer/services/shownHolders';

/** Authored strings for one tool's alerts. */
export interface AgentAlertCopy {
    /** Completes "Agent: ___?". Verb phrase, no full stop. */
    action: PlainText;
    /** One sentence: what changes if they allow it. */
    consequence: PlainText;
    /**
     * Which argument keys name the THING being acted on, in reading order.
     *
     * Only these are shown. Not every argument is a decision input: a
     * 19-digit Console id, a disk path and a boolean flag all cost the reader
     * attention and none of them can be checked.
     *
     * An EMPTY array means the tool acts on the current project and takes no
     * argument naming it — `republish`, `reset_project`.
     * The dialog names the open project instead, so the reader is never asked
     * to approve an unnamed target.
     *
     * This cannot be derived from the tool's shape, which is why it is written
     * down. `delete_project` takes `name`; `delete_adobe_project` takes both
     * `projectId` and `projectName` and must show only the second;
     * `set_site_admin` needs BOTH its `email` and its `admin` boolean, because
     * granting and revoking are different decisions.
     */
    target: string[];
    /**
     * Argument keys for the choices a call made about the thing (a box ticked, an answer given),
     * shown beneath the target. For a tool that acts on the open project and still has a choice to
     * show: `reset_project`'s Uninstall Datapack (step-05 S7), where naming the choice in `target`
     * would have dropped the line naming the project.
     */
    choices?: string[];
    /**
     * Lines naming what the call acts on that its arguments cannot: `clear_demo_data` is handed only
     * a token, so this names the websites the token's check covered (`shownClears.ts`). Shown under
     * the target; nothing when it answers nothing.
     */
    describe?: (args: unknown) => PlainText | undefined;
    /**
     * May the user say "don't ask again this session" for this tool?
     *
     * REQUIRED, so every entry makes the decision explicitly. An optional flag
     * would default the answer, and the default would be wrong for whichever
     * tool someone forgot.
     *
     * A tool must pass BOTH of these tests:
     *
     * 1. **Repeating it is recoverable.** Anything whose consequence says "can't
     *    be undone" fails here immediately.
     * 2. **It does not reach another person.** `set_site_admin` passes the first
     *    test — access can be re-granted — and fails this one, because a
     *    standing grant would let an agent change someone else's access
     *    repeatedly on one approval.
     *
     * Reading all sixteen consequences on 2026-08-25 left exactly TWO: the pair
     * that fires repeatedly inside a single flow and can simply be run again.
     * If a future entry makes it three, be suspicious — the point of a grant is
     * to remove friction from something harmless and frequent, not to reduce
     * prompts in general.
     */
    sessionGrant: boolean;
}

function websitesLine(websites: readonly string[]): PlainText {
    return plainLine`Websites: ${plainList(websites.map(plainName))}`;
}

/** "Websites: Bodea, Tailspin" (by name), the datapack uninstalled first, and the shared-website warning, for the check the token names; nothing for one no check answered. */
function clearedWebsitesLines(args: unknown): PlainText | undefined {
    const shown = shownClearFor((args as { token?: unknown } | null | undefined)?.token);
    if (!shown) return undefined;
    const datapack = shown.datapack ? plainLine`Uninstalls first: ${plainName(shown.datapack)}` : undefined;
    return plainLines([websitesLine(shown.websites), datapack, shown.warning]);
}

/** "Uninstalls first", "Keep their datapacks and data" and "Also lose their demo data": an instance check's projects by fate. */
function instanceProjectLines(projects: readonly ShownProject[]): Array<PlainText | undefined> {
    const uninstalled = projects.filter((p) => p.datapack !== undefined).map((p) => plainName(`${p.datapack} (${p.name})`));
    const kept = projects.filter((p) => p.kept).map((p) => plainName(p.name));
    const losing = projects.filter((p) => !p.kept && p.datapack === undefined).map((p) => plainName(p.name));
    return [
        uninstalled.length > 0 ? plainLine`Uninstalls first: ${plainList(uninstalled)}` : undefined,
        kept.length > 0 ? plainLine`Keep their datapacks and data: ${plainList(kept)}` : undefined,
        losing.length > 0 ? plainLine`Also lose their demo data: ${plainList(losing)}` : undefined,
    ];
}

/** The call's answers about each project's changes, by project name: "Zz Tester: drop; Neighbour Demo: keep as My Neighbour". */
function instanceAnswersLine(args: { changes?: unknown; saveAs?: unknown }, projects: readonly ShownProject[]): PlainText | undefined {
    const changes = args.changes && typeof args.changes === 'object' ? Object.entries(args.changes as Record<string, unknown>) : [];
    if (changes.length === 0) return undefined;
    const names = (args.saveAs && typeof args.saveAs === 'object' ? args.saveAs : {}) as Record<string, unknown>;
    const said = changes.map(([path, answer]) => {
        const project = projects.find((p) => p.path === path)?.name ?? path;
        const name = names[path];
        return answer === 'keep' && typeof name === 'string' ? `${project}: keep as ${name}` : `${project}: ${String(answer)}`;
    });
    return plainLine`Your changes: ${plainName(said.join('; '))}`;
}

/** The websites and projects the instance check the token names showed, and the call's answers; nothing for one no check answered. */
function instanceClearLines(args: unknown): PlainText | undefined {
    const call = (args ?? {}) as { token?: unknown; changes?: unknown; saveAs?: unknown };
    const shown = shownClearFor(call.token);
    if (!shown) return undefined;
    const projects = shown.projects ?? [];
    return plainLines([websitesLine(shown.websites), ...instanceProjectLines(projects), instanceAnswersLine(call, projects)]);
}

/** How many things of the user's the dialog names; the agent was handed them all. */
const ADDED_NAMED = 15;

/**
 * What an uninstall told `added: "remove"` deletes besides the datapack, by name, from the list the agent was
 * handed (DI-40): the argument alone would not say what. Nothing for any other answer.
 */
function addedLines(args: unknown): PlainText | undefined {
    if ((args as { added?: unknown } | null | undefined)?.added !== 'remove') return undefined;
    const lines = (newestForAgent()?.holders ?? []).map(holderLine);
    if (lines.length === 0) return undefined;
    const more = lines.length > ADDED_NAMED ? plainLine`And ${lines.length - ADDED_NAMED} more` : undefined;
    return plainLines([plain('Also deletes what you added:'), ...lines.slice(0, ADDED_NAMED), more]);
}

/** The same for a whole project's reset or delete, which touches Commerce only when told to (`removeData`). */
const addedWithDataLines = (args: unknown): PlainText | undefined =>
    (args as { removeData?: unknown } | null | undefined)?.removeData === true ? addedLines(args) : undefined;

/**
 * The files an `apply_updates` `replaceLocalChanges` replaces in the copy on this computer, each by
 * name (EDS-130): the user's yes must name them, as the Updates window's question does.
 */
function replacedFilesLines(args: unknown): PlainText | undefined {
    const files = (args as { replaceLocalChanges?: unknown } | null | undefined)?.replaceLocalChanges;
    if (!Array.isArray(files) || files.length === 0) return undefined;
    const names = files.filter((file): file is string => typeof file === 'string').map(plainName);
    return plainLines([
        plain("This call only replaces these files in the storefront's copy on this computer with GitHub's version, losing the changes made to them here:"),
        ...names,
    ]);
}

/** What a file load's Replace (`update`) or Keep Both (`saveAs`) does, in one sentence; nothing for a plain add. */
function fileLoadChoiceLine(args: unknown): PlainText | undefined {
    const call = (args ?? {}) as { update?: unknown; saveAs?: unknown };
    if (typeof call.saveAs === 'string' && call.saveAs.trim() !== '') {
        return plainLine`Adds it as ${plainName(call.saveAs.trim())}, leaving the one already in My Datapacks as it is.`;
    }
    return call.update === true ? plain('Replaces the datapack of the same version in My Datapacks.') : undefined;
}

/**
 * "Site: skukla/bodea-source, the Bodea demo package's shared content source that new Bodea
 * projects copy their pages from." for a page call naming `demoPackage`; nothing for one acting
 * on the open project's storefront.
 */
function sourceSiteLine(args: unknown): PlainText | undefined {
    const id = (args as { demoPackage?: unknown } | null | undefined)?.demoPackage;
    if (id === undefined) return undefined;
    const found = packageSourceSite(String(id).trim());
    // The refusal the call will answer with, so the dialog says which of the three it is.
    // Each one already names the package.
    if (!found.ok) return found.error;
    return plainLine`Site: ${sourceSiteWords(found.source)}.`;
}

/**
 * The tools that raise a consent dialog, and what each one says.
 *
 * Membership is deliberate: a dialog appears for an operation that CANNOT be
 * undone by another call, or that reaches beyond this machine — a live site, a
 * shared Adobe project, another person's access. Everything else runs without
 * interrupting, because a prompt on a cheap mutation trains people to click
 * Allow without reading, which costs more than it saves.
 */
export const AGENT_ALERT_COPY: Record<string, AgentAlertCopy> = {
    delete_project: {
        action: plain('Delete this project'),
        consequence:
            plain("Removes the project from this machine, its GitHub repository and DA.live site if the agent asked or your cleanup setting deletes everything, and its datapack's data from Commerce only if the agent asked (Uninstall Datapack below), your changes in it saved first unless the agent was told to drop them. This can't be undone."),
        target: ['name', 'removeData', 'changes', 'saveAs', 'added'],
        describe: addedWithDataLines,
        sessionGrant: false,
    },
    delete_github_repo: {
        action: plain('Delete a GitHub repository'),
        consequence: plain("Deletes the repository and its history on GitHub. This can't be undone."),
        target: ['owner', 'repo'],
        sessionGrant: false,
    },
    delete_adobe_project: {
        action: plain('Delete an Adobe project'),
        consequence:
            plain("Deletes the Adobe Developer Console project and everything inside it. Anyone else using it loses access. This can't be undone."),
        // NOT projectId: a 19-digit Console id is not checkable by a human,
        // and it used to lead this dialog.
        target: ['projectName'],
        sessionGrant: false,
    },
    rename_adobe_project: {
        action: plain('Rename an Adobe project'),
        consequence:
            plain('Changes the Adobe Developer Console project title for everyone who uses it. Rename it back to undo.'),
        // The names, not projectId: a person can check a title, not a 19-digit id.
        target: ['projectName', 'title'],
        sessionGrant: false,
    },
    invoke_runtime_action: {
        action: plain('Run a Runtime action'),
        consequence:
            plain("Runs one deployed action in the project's Adobe I/O Runtime namespace with the payload given, as if Commerce or a timer had called it; the action may write to Commerce or the ERP."),
        target: ['action'],
        sessionGrant: false,
    },
    write_erp_rest: {
        action: plain('Change something in the ERP'),
        consequence:
            plain('Acts on the demo ERP the way its screens do; the ERP then sends the change to Commerce, where it lands on real products, companies or orders.'),
        target: ['method', 'path'],
        sessionGrant: false,
    },
    set_erp_settings: {
        action: plain("Change an ERP's settings"),
        consequence:
            plain('Changes which products this ERP owns and, per website, its sales organisation on the deployed integration — it changes how orders and companies route to this ERP.'),
        target: ['erp', 'website'],
        sessionGrant: false,
    },
    start_erp_downtime: {
        action: plain('Simulate downtime on the demo ERP'),
        consequence:
            plain('The demo ERP refuses every call until the time is up or the downtime is ended, so orders sent to it meanwhile wait and are sent again once it is back.'),
        target: ['erp', 'minutes'],
        sessionGrant: false,
    },
    write_commerce_rest: {
        action: plain('Change data in the Commerce store'),
        consequence:
            plain("Sends this write to the project's live Commerce instance: it changes real store data, and a delete can't be undone."),
        // The method and the path ARE the decision: "DELETE customers/43" reads as
        // what it is. The body can be long and is in the debug log.
        target: ['method', 'path'],
        sessionGrant: false,
    },
    delete_adobe_workspace: {
        action: plain('Delete an Adobe workspace'),
        consequence:
            plain("Deletes the workspace and its credentials from the Adobe project. Anything deployed to it stops working, and this can't be undone."),
        // NOT workspaceId, for the same reason delete_adobe_project shows the name:
        // nobody can verify a Console id by reading it.
        target: ['workspaceName'],
        sessionGrant: false,
    },
    cleanup_dalive_site: {
        action: plain('Delete all content for a site'),
        consequence: plain("Removes every page and asset from the DA.live site. This can't be undone."),
        target: ['org', 'site'],
        sessionGrant: false,
    },
    delete_page: {
        action: plain('Delete a page'),
        consequence:
            plain("Unpublishes and removes the page; visitors stop seeing it at once. This can't be undone."),
        target: ['path'],
        sessionGrant: false,
    },
    write_page: {
        action: plain('Write a page'),
        consequence:
            plain("Replaces the page's content on DA.live, which the live storefront is built from; when publishing, visitors see it at once."),
        // `publish` too: a write that goes live and one that waits for the next
        // publish are different decisions, as granting and revoking are for
        // set_site_admin. Not session-grantable: the page's old content is replaced.
        target: ['path', 'publish'],
        describe: sourceSiteLine,
        sessionGrant: false,
    },
    publish_page: {
        action: plain('Publish a page'),
        consequence: plain("Puts the page's current DA.live content on the live storefront; visitors see it at once."),
        target: ['path'],
        describe: sourceSiteLine,
        sessionGrant: false,
    },
    forget_added_demo: {
        action: plain('Forget an added demo'),
        consequence:
            plain('Takes it off your Welcome step. With deleteRepository, also deletes the repository made from its zip file; projects built on it then lose reset and updates.'),
        target: ['owner', 'repo'],
        sessionGrant: false,
    },
    remove_demo_package: {
        action: plain('Remove this demo package'),
        consequence:
            plain('Takes the description file out of your storefront repository and the card off your Welcome step; colleagues can no longer add it from its link.'),
        target: [],
        sessionGrant: false,
    },
    apply_updates: {
        action: plain("Apply this project's updates"),
        consequence:
            plain("Rewrites the storefront's code, replaces library blocks and brand files you haven't changed, and redeploys components and integrations to their newer versions; with onClash reset, files that clash with your own edits are replaced."),
        target: [],
        describe: replacedFilesLines,
        // Not repeatable on one approval: it rewrites code, and the conflict reset
        // discards the user's own edits (EDS-51).
        sessionGrant: false,
    },
    finish_storefront_update: {
        action: plain('Finish the storefront update fixed with AI'),
        consequence:
            plain("Pushes the fixed update to the storefront's GitHub repository, which updates the live site; with leave, drops the fix in the local copy instead."),
        target: ['project'],
        // Each finish pushes to the live site: never repeatable on one approval.
        sessionGrant: false,
    },
    reset_project: {
        action: plain('Reset this project'),
        consequence:
            plain("Puts the project back to its starting point: a storefront's code and content return to the original template, a headless project's components are deleted and installed again. Anything customised there is lost, and its datapack's data is removed from Commerce too if the agent asked (Uninstall Datapack below), your changes in it saved first unless the agent was told to drop them."),
        target: [],
        choices: ['removeData', 'changes', 'saveAs', 'added'],
        describe: addedWithDataLines,
        sessionGrant: false,
    },
    uninstall_datapack: {
        action: plain('Uninstall a datapack'),
        consequence:
            plain("Deletes what this datapack put in Commerce and puts back any store configuration it changed. This can't be undone."),
        target: ['datapackName', 'version', 'changes', 'added'],
        describe: addedLines,
        sessionGrant: false,
    },
    clear_demo_data: {
        action: plain("Clear this project's demo data"),
        consequence:
            plain("Uninstalls this project's datapack first, when Demo Builder installed it (your changes in it saved first unless the agent was told to drop them). Then deletes what only this project's websites use and no other project's datapack lists, as listed: products, categories, customers, cart rules, companies, shared catalogs, customer groups, attribute sets and attributes. Sets the website settings to the default's value, takes products other websites sell off them, cancels or refunds their orders and closes their returns (bringing in line the ERP of an ERP integration that serves these websites, from Commerce). This can't be undone, except the datapack, which installing it again puts back."),
        target: [],
        describe: (args) => clearedWebsitesLines(args),
        // saveAs is a name in an object, which the dialog does not draw (`consentValue`); changes is the decision.
        choices: ['changes'],
        sessionGrant: false,
    },
    clear_commerce_instance: {
        action: plain("Clear this Commerce instance's websites"),
        consequence:
            plain("Uninstalls first the datapack of each project named below (its changes saved first unless the agent was told to drop them), then deletes everything on these websites that no kept project's datapack lists, whoever put it there: products, categories, customers, cart rules, companies, shared catalogs, customer groups, attribute sets and attributes. Sets the website settings to the default's value, cancels or refunds their orders and closes their returns. Every project on these websites loses its demo data there, except those that keep theirs. This can't be undone, except the datapacks, which can be installed again from the library."),
        target: [],
        // The websites, the projects by fate and the answers by project name: the arguments name only a token and paths.
        describe: (args) => instanceClearLines(args),
        sessionGrant: false,
    },
    reinstall_integration: {
        action: plain('Reinstall an integration in Commerce'),
        consequence:
            plain('Removes the integration from Commerce and installs it again; its saved settings may reset to their defaults.'),
        target: ['id'],
        // The uninstall removes what the app set up in Commerce.
        sessionGrant: false,
    },
    delete_undeclared_runtime_code: {
        action: plain('Delete code an integration left behind'),
        consequence:
            plain("Deletes the Runtime actions in the integration's own packages that its config no longer declares, and the timers and rules that started them. Nothing it still uses is touched."),
        target: ['componentId'],
        // The code is gone for good, though a redeploy of an older version brings it back.
        sessionGrant: false,
    },
    save_app_to_github: {
        action: plain('Save the app to a new GitHub repository'),
        consequence:
            plain("Creates a public repository on your GitHub account or organisation and pushes the app's files to it, leaving out secrets and build output; anyone can see it."),
        target: ['owner', 'repoName'],
        sessionGrant: false,
    },
    delete_app_github_repo: {
        action: plain("Delete the app's GitHub repository"),
        consequence:
            plain('Deletes the repository Demo Builder created for this app, with anything pushed to it since; the app on this computer stays, and this cannot be undone.'),
        target: ['id'],
        sessionGrant: false,
    },
    remove_integration: {
        action: plain('Remove an integration'),
        consequence:
            plain('Undeploys the integration, deletes its files and its Adobe workspace. Anything calling it stops working. If it was associated in Commerce Admin under Apps > App Management, it stays listed there: unassociate it there first.'),
        target: ['id'],
        // The deployment could be redeployed, but the local files are deleted.
        sessionGrant: false,
    },
    add_erp: {
        action: plain('Add another ERP'),
        consequence:
            plain("Creates an Adobe workspace for a new ERP, deploys it there, adds it to the ERP integration's list, saves which products it (and an existing ERP still owning everything) owns, and fills it from Commerce."),
        target: ['name'],
        sessionGrant: false,
    },
    load_erp_demo_data: {
        action: plain('Load demo data into the ERPs'),
        consequence:
            plain("Copies Commerce's products, companies and websites into every ERP (or the one named); a value changed by hand in an ERP is set back to Commerce's. Then publishes each ERP's customer prices into the companies' shared catalogs in Commerce."),
        target: ['id', 'erp'],
        sessionGrant: false,
    },
    assign_erp_products: {
        action: plain('Assign products to an ERP'),
        consequence:
            plain('Writes the ERP\'s tag on the chosen products in Commerce, so they move to it from whichever ERP owns them now. The previous tags are recorded, and Undo last assignment on the ERP\'s card puts them back.'),
        target: ['erp'],
        sessionGrant: false,
    },
    add_erp_owner_to_attribute_sets: {
        action: plain('Add erp_owner to the attribute sets'),
        consequence:
            plain('Adds the erp_owner attribute to every attribute set the store\'s products use that lacks it. Demo Builder records which, and the setup guide can take it out again.'),
        target: ['id'],
        sessionGrant: false,
    },
    undo_erp_assignment: {
        action: plain("Undo an ERP's last assignment"),
        consequence:
            plain('Puts back the tag each product had before that assignment, in Commerce, on the products that still carry it, so they return to the ERP that owned them.'),
        target: ['erp'],
        sessionGrant: false,
    },
    remove_erp_owner_from_attribute_sets: {
        action: plain('Take erp_owner out of the attribute sets'),
        consequence:
            plain('Removes the erp_owner attribute from the attribute sets Demo Builder added it to. It refuses while a product in them is tagged.'),
        target: ['id'],
        sessionGrant: false,
    },
    prepare_commerce_store: {
        action: plain('Apply the demo setup to the Commerce store'),
        consequence:
            plain("Writes the integration's setup steps into the live Commerce store: settings at the default and the website scope, the erp_owner and brand attributes, a warehouse and stock, and a shared catalog per company without one. Each step is checked first and skipped when already done; what was changed is recorded so each step can be undone."),
        target: ['id'],
        sessionGrant: false,
    },
    undo_commerce_store_preparation: {
        action: plain("Undo the demo setup's changes in Commerce"),
        consequence:
            plain('Puts back what the demo setup recorded in the live Commerce store: settings to their previous values, and the attributes, stock and shared catalogs it created deleted (a source it created is disabled, since Commerce cannot delete one).'),
        target: ['id', 'stepId'],
        sessionGrant: false,
    },
    set_commerce_config: {
        action: plain('Change Commerce settings'),
        consequence:
            plain("Writes the named settings into the live Commerce store at the default or the project's website scope, and records the previous values so the same tool can put them back."),
        target: [],
        sessionGrant: false,
    },
    reset_erp_records: {
        action: plain('Reset the ERP records'),
        consequence:
            plain("Cancels every open order the ERPs hold (the rest keep a note; a cancelled order cannot be reopened), undoes the credit limits and company blocks the ERPs set in Commerce, wipes every record in every ERP the integration serves and fills each from Commerce again."),
        target: ['id'],
        sessionGrant: false,
    },
    delete_event_provider: {
        action: plain('Delete an event provider'),
        consequence:
            plain("Deletes the Adobe I/O event provider, and the registrations named with it, from the open project's workspace. Events of its types stop publishing, and anything consuming those registrations goes quiet."),
        // The label, not the id: nobody can verify a provider id by reading it,
        // and the tool refuses when the label does not match the provider.
        target: ['providerLabel'],
        sessionGrant: false,
    },
    migrate_storefront_name: {
        action: plain('Rename this storefront'),
        consequence:
            plain('Copies the content to a new DA.live site and deletes the old one. Existing links to the old name stop working.'),
        // Its `projectPath` argument is an absolute disk path — noise in a
        // dialog. The open project names the target.
        target: [],
        sessionGrant: false,
    },
    remove_block_from_library: {
        action: plain('Remove a block from the storefront'),
        consequence:
            plain("Deletes the block's code from the storefront and pushes it, and takes the block out of the DA.live block list, so authors can no longer add it."),
        // `blockId`, not blockName — and the project too, since the library
        // belongs to one storefront.
        target: ['projectName', 'blockId'],
        sessionGrant: false,
    },
    remove_custom_block_library: {
        action: plain('Remove a custom block library'),
        consequence:
            plain('Takes the library off this project, and the blocks it added out of the storefront and the DA.live block list. Blocks you changed stay, and all of them stay when the library can no longer be read.'),
        target: ['library'],
        sessionGrant: false,
    },
    set_site_admin: {
        action: plain('Change who can administer this site'),
        consequence:
            plain("Grants or revokes another person's admin access to the storefront configuration."),
        // BOTH: granting and revoking are different decisions, and `admin`
        // is the one that says which.
        target: ['email', 'admin'],
        // Recoverable (access can be re-granted) but it reaches ANOTHER PERSON,
        // which fails the second test.
        sessionGrant: false,
    },
    set_content_reader: {
        action: plain("Change who can read this storefront's content"),
        consequence:
            plain("Lets another person read the authored content on DA.live, or stops them. Their own row only."),
        // BOTH, as for set_site_admin: `read` says which direction.
        target: ['email', 'read'],
        // Reaches another person: no session grant.
        sessionGrant: false,
    },
    republish: {
        action: plain('Republish the storefront'),
        // The second sentence is EDS-44: after a store change the same call replaces the
        // old store's product and category pages, which the consent has to say.
        consequence:
            plain("Pushes the settings, code and every page live, as the Republish button does. Visitors see it within minutes. If the store changed, its product and category pages are replaced with the new store's."),
        target: [],
        // Repeatable and recoverable, and it fires several times in one flow -
        // the case a grant exists for.
        sessionGrant: true,
    },
    install_datapack: {
        action: plain('Install a datapack'),
        consequence:
            plain('Writes the chosen data types and what they need into the live Commerce instance, then the datapack\'s store configuration when all of it is chosen. Installing again updates or removes what the datapack made earlier of those types, keeping anything changed in the Admin. Switching to another datapack, or another version of the one this demo uses, uninstalls that one first. Takes several minutes and cannot be paused.'),
        target: ['datapackName', 'version', 'changes', 'added'],
        describe: addedLines,
        sessionGrant: false,
    },
    create_datapack: {
        action: plain('Save to a datapack'),
        consequence:
            plain("Saves what was picked from this project's Commerce instance into My Datapacks: a new save of the project's datapack when it is yours (the save before it is kept; older ones are deleted), else a new datapack of yours by the name given. Nothing in Commerce changes, and nothing goes into the Data Installer's shared catalog."),
        // The pack it writes (named only for an ACO pack). `confirmName` is the
        // proof-of-intent echo, not the target.
        target: ['datapackName', 'version'],
        sessionGrant: false,
    },
    save_store_changes_to_pack: {
        action: plain('Save Commerce changes to a datapack'),
        consequence:
            plain("Saves this datapack as the project's Commerce instance now holds it (or, with no datapack, what was picked from Commerce) into My Datapacks: a new save of the project's datapack when it is yours (the save before it is kept; older ones are deleted), else a new datapack of yours by the name given. The datapack installed is kept as it is, and nothing in Commerce changes."),
        target: ['datapackName', 'version'],
        sessionGrant: false,
    },
    undo_last_save: {
        action: plain('Undo the last save of a datapack'),
        consequence:
            plain("Puts the live Commerce store back to the datapack's save before the last one and deletes the last save from My Datapacks. Changes made in the Admin since are lost."),
        target: ['datapackName'],
        sessionGrant: false,
    },
    restore_datapack: {
        action: plain('Restore a datapack'),
        consequence:
            plain('Puts the live Commerce store back to a previous state of the datapack: as it ships, or your last save or its original. Changes made in the Admin since are lost, unless you chose to save them first.'),
        target: ['datapackName', 'to'],
        sessionGrant: false,
    },
    update_datapack: {
        action: plain('Update a datapack'),
        consequence:
            plain("Writes what a newer version of the datapack changed into the live Commerce store, for the data types named (every type that changed when none are). Records you changed in the Admin are kept as they are."),
        target: ['datapackName', 'dataTypes'],
        sessionGrant: false,
    },
    delete_library_datapack: {
        action: plain('Delete a datapack'),
        consequence:
            plain('Deletes the datapack from My Datapacks: every save of it when the agent asked for every version, else the one version named. It cannot be brought back except by adding its file again.'),
        target: ['datapackName', 'version', 'everyVersion'],
        sessionGrant: false,
    },
    rename_datapack: {
        action: plain('Rename a datapack'),
        consequence:
            plain('Changes the name everyone sees for every version of this datapack in My Datapacks; its data is untouched.'),
        target: ['datapackName', 'displayName'],
        sessionGrant: false,
    },
    mark_demo_builder_datapack: {
        action: plain('Mark a Demo Builder datapack'),
        consequence:
            plain('This datapack is listed under Demo Builder Datapacks for everyone it is shared with, and can no longer be deleted. An agent cannot take the mark off.'),
        target: ['datapackName', 'demoBuilder'],
        sessionGrant: false,
    },
    share_datapack: {
        action: plain('Share or stop sharing a datapack'),
        consequence: plain('Shared, everyone using Demo Builder can see and install every version of this datapack, under Community Datapacks; stopped, only you can.'),
        target: ['datapackName', 'shared'],
        sessionGrant: false,
    },
    add_datapack_from_file: {
        action: plain('Add a datapack from a file'),
        consequence:
            plain('Adds the datapack in this file to My Datapacks, private to you until you share it, with any store configuration the file carries.'),
        // Replace and Keep Both change what the call does (step-07 F1): named, each with what it does.
        target: ['path', 'update', 'saveAs'],
        describe: (args) => fileLoadChoiceLine(args),
        sessionGrant: false,
    },
};

/** Authored copy for a tool, or undefined when nobody has written it yet. */
export function alertCopyFor(toolName: string): AgentAlertCopy | undefined {
    return AGENT_ALERT_COPY[toolName];
}

/** Whether this tool interrupts the user for consent. */
export function raisesConsentDialog(toolName: string): boolean {
    return toolName in AGENT_ALERT_COPY;
}
