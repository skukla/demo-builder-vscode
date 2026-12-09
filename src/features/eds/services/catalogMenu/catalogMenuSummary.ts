/**
 * What a catalog menu run did, in plain words (EDS-24, EDS-61).
 *
 * One text for every path that publishes or removes the category pages — storefront
 * setup, reset and republish report it in their progress and logs, and on their results
 * (`categoryPages` on `reset_project` and `republish`). Written for the SC — no tool
 * names, no field names.
 *
 * Pure, and free of Node imports, so it could run on either side.
 *
 * @module features/eds/services/catalogMenu/catalogMenuSummary
 */

import type { ApplyReport, PageFailure, PageSkip, RemoveReport } from './catalogMenuService';
import { CATEGORY_TEMPLATE_PATH } from './categoryPagePlan';
import type { PageProblem } from './ownedPages';
import { inBrackets } from '@/core/utils/failureSentence';
import { plain, plainClause, plainJoin, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';

type BuildFacts = Omit<ApplyReport, 'record'>;
type RemovalFacts = Omit<RemoveReport, 'record'>;

/** How many paths a sentence names before it says "and N more". */
const NAMED = 5;

function count(n: number, one: PlainText, many = plainLine`${one}s`): PlainText {
    return plainLine`${n} ${n === 1 ? one : many}`;
}

const PAGE = plain('page');
const CATEGORY_PAGE = plain('category page');

function named(items: PlainText[]): PlainText {
    const shown = plainList(items.slice(0, NAMED));
    return items.length > NAMED ? plainLine`${shown} and ${items.length - NAMED} more` : shown;
}

/** "Apparel (/apparel)" when the category is known, else the path. */
function label(skip: PageSkip): PlainText {
    return skip.name ? plainLine`${plainName(skip.name)} (${plainName(skip.path)})` : plainName(skip.path);
}

function skippedSentences(skipped: PageSkip[]): PlainText[] {
    const edited = skipped.filter((s) => s.reason === 'edited').map(label);
    if (!edited.length) return [];
    const it = plain(edited.length === 1 ? 'it' : 'them');
    return [plainLine`Left ${count(edited.length, PAGE)} alone because you edited ${it} (${named(edited)}).`];
}

/** "Signs uses your page at /safety-signage." — one sentence per category, then a count. */
function ownPageSentences(skipped: PageSkip[]): PlainText[] {
    const own = skipped.filter((s) => s.reason === 'has-own-page');
    const rest = own.length - NAMED;
    return [
        ...own
            .slice(0, NAMED)
            .map((s) => plainLine`${plainName(s.name ?? s.path)} uses your page at ${plainName(s.ownPage ?? s.path)}.`),
        ...(rest > 0
            ? [plainLine`${count(rest, plain('more category uses'), plain('more categories use'))} your own pages.`]
            : []),
    ];
}

function legacySentence(removed: string[]): PlainText[] {
    if (!removed.length) return [];
    return [
        plainLine`Removed ${count(removed.length, CATEGORY_PAGE)} Demo Builder wrote in DA.live; the product page service serves those addresses now.`,
    ];
}

function templateSentence(template: BuildFacts['template']): PlainText[] {
    if (template.status === 'written') {
        return [
            plainLine`Wrote the category page template at ${plainName(CATEGORY_TEMPLATE_PATH)}; edit it to change every category page, then republish.`,
        ];
    }
    if (template.status === 'failed') {
        return [
            plainLine`Couldn't write the category page template${inBrackets(template.said)}; category pages use a plain layout until it exists.`,
        ];
    }
    return [];
}

function prunedSentence(pruned: BuildFacts['pruned']): PlainText[] {
    if (!pruned || pruned.status === 'nothing') return [];
    if (pruned.status === 'removed') {
        return [plainLine`Took down ${count(pruned.liveRemoved, CATEGORY_PAGE)} for categories the store no longer has.`];
    }
    return [pruned.summary];
}

function sheetSentences(report: BuildFacts): PlainText[] {
    if (report.sheet !== 'published') {
        return [
            plainLine`Couldn't publish the list of pages you wrote at category addresses${inBrackets(report.sheet.said)}, so no category page was published; ${RETRY_BUILD}.`,
        ];
    }
    const n = report.authored.length;
    if (n === 0) return [];
    const what =
        n === 1 ? plain("1 page you wrote at a category's address") : plainLine`${n} pages you wrote at category addresses`;
    const it = plain(n === 1 ? 'it' : 'them');
    const pages = named(report.authored.map(plainName));
    return [plainLine`Kept ${what} (${pages}): the product page service leaves ${it} alone.`];
}

function publishedSentence(report: BuildFacts): PlainText[] {
    if (report.sheet !== 'published') return [];
    if (report.deferred) return [plain('Category pages are published the first time someone opens one.')];
    return report.published.length ? [plainLine`Published ${count(report.published.length, CATEGORY_PAGE)}.`] : [];
}

/** What the SC does to try again: a build re-runs on Republish, a removal on the next reset. */
const RETRY_BUILD = plain('republish the storefront to try again');
const RETRY_REMOVAL = plain('reset the storefront again to retry');

/** The pages, each with why when the cause is known; the raw reasons are in the log (`rawReasons`). */
function failedSentence(failed: PageFailure[], verb: PlainText, retry: PlainText, noun = PAGE): PlainText[] {
    if (!failed.length) return [];
    const detail = named(
        failed.map((f) => (f.said ? plainLine`${plainName(f.path)}: ${plainClause(f.said)}` : plainName(f.path))),
    );
    return [plainLine`${count(failed.length, noun)} couldn't be ${verb}; ${retry} (${detail}).`];
}

/** Whose categories the retry advice names: the whole store's, or only the ones turned down. */
function declinedCategories(declined: number, published: number): PlainText {
    if (published === 0) return plain("the store's categories");
    return plain(declined === 1 ? 'that category' : 'those categories');
}

/**
 * The pages the product page overlay turned down (EDS-114), as one sentence: Helix's own words name
 * DA.live, which only answered because the overlay would not, and that sent the SC to the wrong
 * place. "For this store" only when it turned down every page it was asked for: it can decline one
 * category it does not find and serve the rest. The raw words stay in the log (`rawReasons`).
 *
 * Then that a retry may not help (owner, 2026-12-07): one possible cause, not yet confirmed, is a
 * store whose categories shoppers cannot see, which a republish does not change
 * (`.rptc/backlog/2026-12-07-catalog-menu-category-404.md`). "May", because the step cannot tell
 * which cause it was. Skip This Step is the paused creation's button; reset and republish have none.
 */
function declinedSentence(failed: PageFailure[], published: number): PlainText[] {
    if (!failed.length) return [];
    const pages = plainLine`${count(failed.length, CATEGORY_PAGE)} (${named(failed.map((f) => plainName(f.path)))})`;
    const what =
        published === 0
            ? plainLine`category pages for this store, so ${pages} ${plain(failed.length === 1 ? 'was' : 'were')}n't published`
            : pages;
    return [
        plainLine`The product page service wouldn't serve ${what}; ${RETRY_BUILD}.`,
        plainLine`If it fails again, ${declinedCategories(failed.length, published)} may not be visible to shoppers: report it, and choose Skip This Step if project creation has paused on it.`,
    ];
}

function navFailure(navError: PageProblem | undefined, retry: PlainText): PlainText {
    return plainLine`Couldn't update your nav${inBrackets(navError?.said)}; ${retry}.`;
}

/**
 * What was thrown behind a run's sentences, for the Debug Logs: the sentences above carry only the
 * causes Demo Builder knows.
 *
 * @param report - what `applyCatalogMenu` or `removeCatalogMenu` reported
 * @returns one line per page or part that failed; none when nothing did
 */
export function rawReasons(report: BuildFacts | RemovalFacts): string[] {
    const pages = 'legacyFailed' in report ? [...report.failed, ...report.legacyFailed] : report.failed;
    const template = 'legacyFailed' in report && report.template.status === 'failed' ? report.template : undefined;
    return [
        ...pages.map((f) => `${f.path}: ${f.error}`),
        ...(template ? [`${CATEGORY_TEMPLATE_PATH}: ${template.error}`] : []),
        ...(typeof report.sheet === 'object' ? [`authored pages list: ${report.sheet.error}`] : []),
        ...(report.navError ? [`nav: ${report.navError.error}`] : []),
    ];
}

const BUILD_NAV: Record<Exclude<BuildFacts['nav'], 'failed'>, PlainText> = {
    added: plain('Added the catalog menu to your nav.'),
    'line-updated': plain(
        "Rewrote the catalog menu lines in your nav in the wording your storefront's menu block reads.",
    ),
    'links-updated': plain('Updated the catalog menu links in your nav.'),
    'already-present': plain('The catalog menu was already in your nav.'),
    'no-menu-list': plain('Your nav has no list for the menu line, so the menu was not added.'),
    'not-a-page': plain("Your nav isn't a page Demo Builder can edit, so the menu was not added."),
    missing: plain('Your storefront has no nav page, so the menu was not added.'),
};

const REMOVAL_NAV: Record<Exclude<RemovalFacts['nav'], 'failed'>, PlainText> = {
    removed: plain('Took the catalog menu out of your nav.'),
    'removed-kept-links': plain('Took the catalog menu out of your nav and kept the links you typed in its table.'),
    'not-present': plain('The catalog menu was no longer in your nav.'),
    'not-recorded': plain(''),
    missing: plain('Your storefront has no nav page.'),
};

/**
 * @param report - what `applyCatalogMenu` reported
 * @returns the summary
 */
export function describeBuild(report: BuildFacts): PlainText {
    const unsafe = report.unsafe.map((u) => plainName(u.name));
    return plainJoin([
        ...publishedSentence(report),
        ...sheetSentences(report),
        ...declinedSentence(
            report.failed.filter((f) => f.declined),
            report.published.length,
        ),
        ...failedSentence(
            report.failed.filter((f) => !f.declined),
            plain('published'),
            RETRY_BUILD,
            CATEGORY_PAGE,
        ),
        ...prunedSentence(report.pruned),
        ...templateSentence(report.template),
        ...ownPageSentences(report.skipped),
        ...legacySentence(report.legacyRemoved),
        ...failedSentence(report.legacyFailed, plain('removed'), RETRY_BUILD),
        ...skippedSentences(report.skipped),
        ...(unsafe.length
            ? [
                  plainLine`Skipped ${count(unsafe.length, plain('category'), plain('categories'))} whose web address the storefront can't serve (${named(unsafe)}).`,
              ]
            : []),
        report.nav === 'failed' ? navFailure(report.navError, RETRY_BUILD) : BUILD_NAV[report.nav],
    ]);
}

function isNothing(report: RemovalFacts): boolean {
    const touched = report.removed.length + report.alreadyGone.length + report.skipped.length;
    const overlayPages = report.categoryPages !== undefined && report.categoryPages.status !== 'nothing';
    const template = report.template !== 'not-recorded';
    const sheetFailed = typeof report.sheet === 'object';
    return (
        touched + report.failed.length === 0 &&
        report.nav === 'not-recorded' &&
        !overlayPages &&
        !template &&
        !sheetFailed
    );
}

const REMOVAL_TEMPLATE: Partial<Record<string, PlainText>> = {
    removed: plain('Removed the category page template.'),
    edited: plain('Left the category page template alone because you edited it.'),
};

function removalTemplateSentence(template: RemovalFacts['template']): PlainText[] {
    const sentence = typeof template === 'string' ? REMOVAL_TEMPLATE[template] : undefined;
    return sentence ? [sentence] : [];
}

/**
 * @param report - what `removeCatalogMenu` reported
 * @returns the summary
 */
export function describeRemoval(report: RemovalFacts): PlainText {
    if (isNothing(report)) {
        return plain('There is no catalog menu from Demo Builder on this storefront, so nothing was removed.');
    }
    const gone = report.alreadyGone.length;
    const was = plain(gone === 1 ? 'was' : 'were');
    const sentences = [
        ...(report.removed.length ? [plainLine`Removed ${count(report.removed.length, CATEGORY_PAGE)}.`] : []),
        ...(gone ? [plainLine`${count(gone, PAGE)} ${was} already gone.`] : []),
        ...removalTemplateSentence(report.template),
        ...(typeof report.sheet === 'object'
            ? [
                  plainLine`Couldn't take down the list of pages you wrote at category addresses${inBrackets(report.sheet.said)}; ${RETRY_REMOVAL}.`,
              ]
            : []),
        ...(report.categoryPages && report.categoryPages.status !== 'nothing' ? [report.categoryPages.summary] : []),
        ...skippedSentences(report.skipped),
        ...failedSentence(report.failed, plain('removed'), RETRY_REMOVAL),
        report.nav === 'failed' ? navFailure(report.navError, RETRY_REMOVAL) : REMOVAL_NAV[report.nav],
    ];
    return plainJoin(sentences.filter(Boolean));
}
