/**
 * Unified patch-report helper.
 *
 * Aggregates content-patch and code-patch results into one report shape so
 * both patch domains surface identically: per-patch warn-level log lines
 * (each unapplied patch named with its target and reason) and a single
 * warning toast (one notification per create/reset, not one per domain).
 *
 * Per ADR-006 D1 (proceed-and-warn): unapplied patches never block
 * create/reset; the toast is the in-the-moment loud signal, and the
 * drift-gate (Step 7) is the durable signal. Per plan step-02.md the
 * content-patch path (silent `logger.debug` today at
 * `daLiveContentOperations.ts:391`) is routed through this same helper
 * so content + code patches surface consistently — a small consistency
 * win, not a new system.
 *
 * Headless safety: the `showWarning` callback is optional. MCP/AI
 * contexts pass nothing and get warn-level logging only; UI-bound
 * callers wire `vscode.window.showWarningMessage` for the toast.
 *
 * @module features/eds/services/patches/patchReportHelper
 */

import type { CodePatchResult } from './codePatchRegistry';
import type { ContentPatchResult } from './contentPatchRegistry';
import { OBSOLETE_MISS_THRESHOLD, trackPatchMisses } from './patchMissTracker';
import { plain, plainLine, plainList, plainName, type PlainText } from '@/core/utils/plainText';
import type { Logger } from '@/types/logger';
import type { StorefrontBrokenLink } from '@/types/webviewPayloads';

/**
 * Normalized per-patch entry. Content and code results are merged onto
 * the same shape so the toast can name them in one list without the
 * caller having to know which kind each came from.
 *
 * `target` is the page path for content patches and the repo-relative
 * file path for code patches — both answer "what did this patch try
 * to change?" in a way the user recognises.
 */
export interface UnifiedPatchResult {
    kind: 'content' | 'code' | 'reference';
    patchId: string;
    target: string;
    applied: boolean;
    reason?: string;
}

/**
 * Aggregated patch outcome across one create/reset run.
 *
 * `results` is appended to in insertion order; callers don't reorder.
 * Applied results are recorded too (not just failures) so callers can
 * diff across runs for diagnostics.
 */
export interface PatchReport {
    results: UnifiedPatchResult[];
    /**
     * Path prefixes whose references a LATER stage of the same run is
     * configured to supply, so the completeness audit must not report them as
     * dropped.
     *
     * Hybrid packages copy brand content first and then overlay `/customer/*`
     * from the canonical B2B content site. The brand source legitimately has
     * none of those pages, so auditing them during the copy names a gap the
     * very next pipeline step fills — six warnings on every correct create and
     * reset, which is exactly how a warning channel stops being read.
     *
     * Set by the caller that knows the later stage is configured; absent means
     * audit everything, so the default stays loud.
     */
    deferredReferencePrefixes?: string[];
    /**
     * Each internal link a copied page carries, and the copied pages carrying
     * it. Filled while copying, so the audit can say WHERE a broken link is,
     * which is what someone fixing it needs.
     */
    linkedFrom?: Map<string, Set<string>>;
    /** Source paths the content site answered 404 for: they do not exist there. */
    missingOnSource?: Set<string>;
    /**
     * Links to pages the source lacks too (2026-10-07). Not a gap in the copy,
     * so never in the toast: the caller records them on the project, a reset's
     * last view names them, and Diagnostics lists them.
     */
    brokenLinks?: StorefrontBrokenLink[];
}

/**
 * True when `target` falls under a prefix a later stage will supply.
 *
 * @param report - The run's report; an absent prefix list defers nothing.
 * @param target - Site-relative path of the referenced document.
 */
export function isDeferredReference(report: PatchReport | undefined, target: string): boolean {
    return (report?.deferredReferencePrefixes ?? []).some(prefix => target.startsWith(prefix));
}

/** Create a fresh empty report. Callers pass this to the patch-applying functions. */
export function createPatchReport(): PatchReport {
    return { results: [] };
}

/**
 * Push a content-patch result into the report. Normalizes `pagePath`
 * (content's identifier) onto `target` so the toast can list both
 * patch kinds uniformly.
 */
export function addContentResult(report: PatchReport, result: ContentPatchResult): void {
    report.results.push({
        kind: 'content',
        patchId: result.patchId,
        target: result.pagePath,
        applied: result.applied,
        reason: result.reason,
    });
}

/**
 * Push a code-patch result into the report. Code results already use
 * `target`, so this is a straight kind-tagged copy.
 */
export function addCodeResult(report: PatchReport, result: CodePatchResult): void {
    report.results.push({
        kind: 'code',
        patchId: result.patchId,
        target: result.target,
        applied: result.applied,
        reason: result.reason,
    });
}

/**
 * Push a content-completeness audit result: a document referenced by copied
 * content (e.g. the /customer/nav fragment) that could not be copied from
 * source. Recorded as an unapplied `reference` entry so it rides the same
 * proceed-and-warn surface as unapplied patches (D1) — visible, never fatal.
 */
export function addReferenceResult(report: PatchReport, target: string, reason?: string): void {
    report.results.push({
        kind: 'reference',
        patchId: target,
        target,
        applied: false,
        reason,
    });
}

/** Remember that `page` (a copied page) links to `link`. */
export function addLinkedFrom(report: PatchReport, link: string, page: string): void {
    report.linkedFrom ??= new Map();
    const pages = report.linkedFrom.get(link) ?? new Set<string>();
    pages.add(page);
    report.linkedFrom.set(link, pages);
}

/** Remember that the content site has no page at `path` (it answered 404). */
export function addMissingOnSource(report: PatchReport, path: string): void {
    report.missingOnSource ??= new Set();
    report.missingOnSource.add(path);
}

/** The block library's own docs pages: for authors, not the storefront a demo shows (walk F209). */
const LIBRARY_DOCS = '/docs/library/';

/**
 * Record `link` as broken: the source has no such page either. The pages
 * carrying it come from `linkedFrom`, sorted, so the record is stable. A link only
 * the block library's docs pages carry is left out, and those pages are not named.
 */
export function addBrokenLink(report: PatchReport, link: string): void {
    const carriers = [...(report.linkedFrom?.get(link) ?? [])];
    const pages = carriers.filter((page) => !page.startsWith(LIBRARY_DOCS)).sort();
    if (carriers.length > 0 && pages.length === 0) return;
    report.brokenLinks ??= [];
    report.brokenLinks.push({ link, pages });
}

/** Filter to entries where `applied` is false. */
export function getUnapplied(report: PatchReport): UnifiedPatchResult[] {
    return report.results.filter(r => !r.applied);
}

/**
 * Format the warning-toast message for a set of unapplied patches.
 *
 * Returns an empty string when there are none (callers can use the
 * result as a falsy guard).
 *
 * Tone: communicates that the demo continues (D1 — proceed-and-warn),
 * names every unapplied patch by id, and points at the drift-gate as
 * the durable surface for follow-up. Exact wording can evolve; the
 * load-bearing properties are "names ids" and "doesn't imply the
 * demo is broken."
 */
export function formatUnappliedToast(
    unapplied: UnifiedPatchResult[],
    missCounts: Record<string, number> = {},
): PlainText {
    if (unapplied.length === 0) return plain('');

    const patches = unapplied.filter(u => u.kind !== 'reference');
    const references = unapplied.filter(u => u.kind === 'reference');
    const clauses: PlainText[] = [];

    if (patches.length > 0) {
        const noun = plain(patches.length === 1 ? 'patch' : 'patches');
        const ids = plainList(patches.map(p => plainName(p.patchId)));
        clauses.push(plainLine`${patches.length} ${noun} didn't apply (${ids})`);
    }
    if (references.length > 0) {
        const noun = plain(references.length === 1 ? 'referenced document' : 'referenced documents');
        const pages = plainList(references.map(r => plainName(r.target)));
        clauses.push(plainLine`${references.length} ${noun} couldn't be copied (${pages})`);
    }

    // "This toast is the only detector" is literal for CONTENT patches: the
    // LKG drift-gate verifies code ledgers against clonable canonicals, but
    // content patches target DA.live-authored pages it never reads. Two
    // obsolete content patches sat undetected until a user read this toast
    // (2026-08-23) — so the copy asks for the report instead of promising a
    // gate that is not watching.
    // Escalation from the miss tracker: at the threshold, "might be obsolete"
    // becomes "is likely obsolete" with the count — the durable drift signal
    // content patches otherwise lack (patchMissTracker's docstring has the
    // full story).
    const obsolete = Object.entries(missCounts)
        .filter(([, n]) => n >= OBSOLETE_MISS_THRESHOLD)
        .map(([id, n]) => plainLine`${plainName(id)} has not applied in ${n} consecutive runs — likely obsolete, retire it from the ledger`);
    clauses.push(...obsolete);

    // The closing line names the cause a reader can act on. A missed PATCH is
    // ours to retire; a referenced page that is not there is the content site's
    // (a colleague's demo most often), and calling it a patch sent an SC
    // looking for one that did not exist (2026-09-12).
    const tail =
        patches.length > 0 || obsolete.length > 0
            ? plain('If this repeats on every create/reset, the patch is likely obsolete — please report it.')
            : plain("Those pages don't exist on the content site the demo copies from.");
    const said = clauses.reduce((all, clause) => plainLine`${all}; ${clause}`);
    return plainLine`Demo Builder: ${said} during create/reset. The demo continues with these omitted. ${tail}`;
}

/**
 * Write one warn-level log line per unapplied entry. No-op for an
 * all-applied report. Kind, target, and reason are all included so
 * the log line is self-contained for debugging.
 */
export function logUnapplied(report: PatchReport, logger: Logger): void {
    const unapplied = getUnapplied(report);
    for (const item of unapplied) {
        if (item.kind === 'reference') {
            logger.warn(`[Content] referenced document not copied: ${item.target}${item.reason ? ` (${item.reason})` : ''}`);
        } else {
            logger.warn(`[Patch] ${item.kind} patch '${item.patchId}' not applied to ${item.target}: ${item.reason ?? 'unknown'}`);
        }
    }
}

/**
 * One-call entry point: log every unapplied patch and (optionally)
 * fire the warning toast. The standard call site at the end of
 * create/reset.
 *
 * Toast fires only when there's something unapplied — never a false
 * positive on an all-applied run.
 *
 * `showWarning` is optional for headless safety. When omitted (MCP /
 * AI reset tool) the helper still logs every unapplied entry.
 */
export async function reportUnapplied(
    report: PatchReport,
    logger: Logger,
    showWarning?: (message: PlainText) => void,
): Promise<void> {
    logUnapplied(report, logger);
    // Count consecutive misses even on an all-applied run — applying is what
    // RESETS a patch's counter. Fail-open inside; never blocks the report.
    const missCounts = await trackPatchMisses(report, logger);
    for (const [id, n] of Object.entries(missCounts)) {
        if (n >= OBSOLETE_MISS_THRESHOLD) {
            logger.warn(
                `[Patch] '${id}' has not applied in ${n} consecutive runs — likely obsolete; retire it from the ledger`,
            );
        }
    }
    const unapplied = getUnapplied(report);
    if (unapplied.length === 0) return;
    showWarning?.(formatUnappliedToast(unapplied, missCounts));
}
