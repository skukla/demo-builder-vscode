#!/usr/bin/env node
/**
 * Refuse to push a stylesheet change with no resting baseline behind it.
 *
 * WHY THIS EXISTS. A CSS change that breaks a surface produces NO error anywhere:
 * each webview bundle is built alone, and a feature stylesheet reaches only the bundles whose
 * entry imports it, so a class can be styled on one surface and simply absent on
 * the next with nothing failing. `webview-visual-baseline` is the instrument that
 * turns that into a readable diff, and until 2026-09-10 nothing required it.
 *
 * That day a dashboard regression reached a release spot-check. The label padding
 * on a tile had started eating 19px once `box-sizing: border-box` began applying,
 * and the day's CSS work had been verified with the INTERACTION capture alone —
 * which cannot see a width, a padding, or a rule that stopped applying. The skill
 * already said which capture was the base; a doc could not make anyone run it.
 *
 * Three things were built, and this is the one the first two existed for:
 *   1. every capture records itself to `reports/visual-baseline/`
 *   2. `captureInteractions` refuses to run before a resting capture exists
 *   3. THIS — the push refuses when the evidence is absent
 *
 * WHAT IT ASSERTS. For the stylesheets in this push, at least one RESTING capture
 * is evidence about them, one of two ways:
 *   - it ran while one of them was MODIFIED (the record carries `dirtyPaths`, the
 *     files dirty at capture time): the authoring workflow, where captures happen on
 *     a dirty tree BEFORE the commit, so a timestamp comparison would reject it;
 *   - or it ran AT THE COMMIT BEING PUSHED (the record's `sha` equals HEAD, and the
 *     range is a commit range): the merge and cherry-pick workflow, where the
 *     stylesheets arrive already committed and are never dirty on this branch
 *     (PL-63, 2026-09-24 — the check had refused two releases and a push on that
 *     path, and its only outcome there was the bypass, which is the failure mode,
 *     not the refusal). A capture of the exact tree being pushed is stronger
 *     evidence than one taken mid-edit, not weaker. The dirty-tree question
 *     (`HEAD` alone, the convention proof) keeps the dirtyPaths rule only.
 *
 * A stylesheet that changed only in comments or spacing needs no capture: nothing on a screen can have moved
 * (`lib/cssComments.js`). Until 2026-12-02 such a push could only go through on the bypass.
 *
 * WHY IT IS NOT IN `npm run gate`. Two reasons, each fatal to that placement.
 * `gate` is the inner-loop command, run constantly while iterating — and mid-edit
 * is exactly when no capture exists yet. And CI runs the same checks with no
 * browser and no records directory, so there it would fail every time and be
 * switched off within a week. This is a LOCAL pre-push question: you are about to
 * publish this.
 *
 * WHAT IT CANNOT DO: it cannot tell you the diff was empty. It proves a baseline
 * was taken, not that anyone read it. That step is still a person's.
 *
 * Usage:
 *   node scripts/check-css-baseline.mjs <range>     # e.g. origin/develop..HEAD
 *   node scripts/check-css-baseline.mjs             # defaults to @{upstream}..HEAD
 *
 * Bypass, when a capture is genuinely impossible (no browser on this machine):
 *   CSS_BASELINE_BYPASS="why" git push
 * It passes and prints the reason. Prefer it over `--no-verify`, which also throws
 * away the whole quality gate.
 */
import { execSync } from 'child_process';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { changedBeyondComments } from './lib/cssComments.js';
import { ALL_SURFACES, surfacesReaching } from '../.claude/skills/webview-visual-baseline/css-reach.mjs';

const ROOT = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const RECORDS = join(ROOT, 'reports', 'visual-baseline');

function sh(cmd) {
    try {
        return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim();
    } catch {
        return '';
    }
}

/** The stylesheets in the range, or null when git cannot read it: that is not "none changed". */
function changedStylesheets(range) {
    try {
        const out = execSync(`git diff --name-only ${range} -- "src/**/*.css"`, { cwd: ROOT, encoding: 'utf8' });
        return out.split('\n').filter(Boolean);
    } catch {
        return null;
    }
}

/**
 * Every recorded resting capture, newest first.
 *
 * Returns null when the directory is ABSENT, which is a different fact from an
 * empty one — reporting "none" for both is how a broken instrument reads as a
 * clean result.
 */
function restingRecords() {
    if (!existsSync(RECORDS)) return null;
    const out = [];
    for (const name of readdirSync(RECORDS)) {
        if (!name.endsWith('.json')) continue;
        try {
            const rec = JSON.parse(readFileSync(join(RECORDS, name), 'utf8'));
            if (rec && rec.kind === 'resting') out.push({ name, ...rec });
        } catch {
            /* unreadable — not evidence */
        }
    }
    return out.sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt)));
}

function fail(files, why, surfaces = []) {
    console.error(`
css-baseline: REFUSED — this push changes ${files.length} stylesheet(s) and no resting
baseline was captured while they were modified.

  ${why}

${files.map((f) => `  - ${f}`).join('\n')}

A CSS change that breaks a surface fails SILENTLY: each webview bundle is built alone and
a feature stylesheet reaches only the ones whose entry imports it, so a class can be
styled on one surface and absent on the next with no error anywhere.

Capture one:

  eval "$(.claude/skills/webview-visual-baseline/serve.sh --build)"
  # drive a browser at $VR_BASE and run capture.js's
  # capture({ surfaces: ${JSON.stringify(surfaces)}, sentinel: $VR_SENTINEL })
  # (the surfaces these stylesheets reach; css-reach.mjs --changed names them)
  .claude/skills/webview-visual-baseline/serve.sh --stop

The capture records itself; re-run the push once it has.

A merge or cherry-pick that brought the stylesheets in already committed is not a
reason to bypass: capture at HEAD and the record's sha satisfies this check.

Genuinely cannot capture here (no browser on this machine)?
  CSS_BASELINE_BYPASS="reason" git push
That keeps the rest of the quality gate, which --no-verify does not.
`);
    process.exit(1);
}

const bypass = process.env.CSS_BASELINE_BYPASS;
const range = process.argv[2] || `${sh('git rev-parse --abbrev-ref @{upstream}') || 'HEAD~1'}..HEAD`;

const touched = changedStylesheets(range);
if (touched === null) {
    if (bypass) {
        console.log(`css-baseline: BYPASSED — ${bypass}`);
        process.exit(0);
    }
    console.error(`
css-baseline: REFUSED — git cannot read ${range}, so nothing says which stylesheets this push changes.
Usually the remote has a commit this clone does not. Run git fetch, then push again.
`);
    process.exit(1);
}
if (touched.length === 0) {
    process.exit(0); // silent: the overwhelmingly common case
}

const sheets = changedBeyondComments(ROOT, range, touched);
if (sheets.length < touched.length) {
    console.log(`css-baseline: ${touched.length - sheets.length} stylesheet(s) changed only in comments or spacing, so need no baseline.`);
}
if (sheets.length === 0) process.exit(0);

if (bypass) {
    console.log(`css-baseline: BYPASSED — ${bypass}`);
    console.log(`  ${sheets.length} stylesheet(s) pushed with no baseline required.`);
    process.exit(0);
}

// Only the surfaces these stylesheets reach can have moved, so only they need capturing
// (owner, 2026-11-04: a capture of all nine for one stylesheet took over half an hour).
// A stylesheet that reaches nothing now was deleted or moved, and the surfaces that imported it
// cannot be read back from this tree: then every surface, the safe direction.
const found = await surfacesReaching(ROOT, sheets);
const reach = found.length > 0 ? found : ALL_SURFACES;

const records = restingRecords();
if (records === null) {
    fail(sheets, 'reports/visual-baseline/ does not exist — no capture has ever run here.', reach);
}

const head = sh('git rev-parse HEAD');
// The sha route answers "was THIS commit captured" — a question only a commit range
// asks. `HEAD` alone asks about the dirty tree, where a capture of the last commit
// says nothing about the edit sitting on top of it.
const committedRange = range.includes('..');
const timely = records.filter(
    (r) =>
        (Array.isArray(r.dirtyPaths) && r.dirtyPaths.some((p) => sheets.includes(p))) ||
        (committedRange && Boolean(head) && r.sha === head)
);

if (timely.length === 0) {
    fail(
        sheets,
        records.length
            ? `${records.length} resting capture(s) recorded, none while these files were modified and none at HEAD ${String(head).slice(0, 9)}.`
            : 'No resting capture has been recorded at all.',
        reach
    );
}

// A capture counts when it covered every surface these stylesheets reach.
const missingFrom = (r) => reach.filter((s) => !(Array.isArray(r.surfaces) && r.surfaces.includes(s)));
const matched = timely.filter((r) => missingFrom(r).length === 0);
if (matched.length === 0) {
    fail(sheets, `the capture taken for this change left out ${missingFrom(timely[0]).join(', ')}, which these stylesheets reach.`, reach);
}

const how =
    matched[0].sha === head && committedRange
        ? 'captured at the commit being pushed'
        : 'captured while the files were modified';
console.log(`css-baseline: OK — ${sheets.length} stylesheet(s), baseline ${matched[0].name}`);
console.log(`  ${how}: ${matched[0].capturedAt} at ${String(matched[0].sha).slice(0, 9)}`);
process.exit(0);
