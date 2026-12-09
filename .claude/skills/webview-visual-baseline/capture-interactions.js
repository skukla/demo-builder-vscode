/**
 * Interaction-state fingerprints — hover, focus and active (PL-21 phase 4 step 0).
 *
 * The last machine-buildable condition on ADR-018's evidence bar for migrating
 * existing CSS: "capture interaction states (hover, focus, disabled, error) — and
 * those are exactly where Spectrum's own rules concentrate."
 *
 * On 2026-09-08, 147 rules across our stylesheets carried an interaction selector
 * (68 `:hover`, 45 `:focus`, 19 `:focus-visible`, 8 `:disabled`, 5 `:active`), and
 * the resting fingerprint in `capture.js` cannot see ONE of them. The layer fix changes which
 * of our rules beat Spectrum's, so a net blind to hover is blind exactly where the
 * risk is highest.
 *
 * WHY THIS IS A SEPARATE FILE FROM capture.js. `capture.js` is evaluated INSIDE the
 * page. Forcing a pseudo-class cannot be done from page JS — `:hover` is driven by
 * the browser's own input state and there is no DOM API for it. It needs CDP
 * (`CSS.forcePseudoState`), which is driven from PLAYWRIGHT, outside the page. So
 * this runs as the body of a `browser_run_code` call and takes `page`, where
 * `capture.js` takes nothing and runs in `browser_evaluate`.
 *
 * REJECTED ALTERNATIVE, recorded so it is not re-attempted: rewriting every
 * `:hover` selector into a marker class and toggling that class. Specificity would
 * survive (`:hover` and `.cls` are both 0-1-0) but it requires enumerating rules
 * through the CSSOM, and on 2026-09-08 the CSSOM under-reported this bundle's
 * largest sheet by two orders of magnitude — 21 rules exposed for 225,251
 * characters of CSS that demonstrably applies. Whatever the cause, an instrument
 * built on that enumeration would silently measure a fraction of the rules.
 * Forcing the state and reading `getComputedStyle` avoids the question entirely.
 *
 *     const before = await captureInteractions(page);
 *     // ... change CSS, rebuild, re-copy bundles ...
 *     const after  = await captureInteractions(page);
 *     diffInteractions(before, after)
 *
 * Keys are `surface|selectorIndex|state`, and the element's accessible label rides
 * along so a diff names something a human recognises rather than an index.
 */

/** Matches capture.js. Keep the two lists in step or the diffs are not comparable. */
const PROPS = [
    'color', 'background-color', 'font-size', 'font-weight', 'padding', 'margin',
    'display', 'position', 'width', 'height', 'border', 'flex-direction',
    'align-items', 'justify-content', 'opacity', 'text-align',
    'box-shadow', 'border-radius', 'z-index', 'transform', 'overflow', 'outline', 'gap',
    'letter-spacing', 'text-transform', 'line-height',
];

const SURFACES = [
    'wizard', 'dashboard', 'configure', 'sidebar',
    'projectsList', 'aiOverview', 'integrations', 'dataInstaller', 'siteAccess',
];

/**
 * What counts as interactive. Deliberately wider than `button, a` — Spectrum
 * renders pressables as `div[role=button]` and its fields put the focus ring on an
 * inner input rather than the labelled wrapper.
 */
const INTERACTIVE =
    'button, a, input, select, textarea, summary, ' +
    '[role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="checkbox"], ' +
    '[role="switch"], [role="option"], [tabindex]:not([tabindex="-1"])';

const STATES = ['hover', 'focus', 'active'];

/**
 * Each surface's fewest interactive elements. Under it, the surface mounted part of
 * itself (on 2026-09-09 integrations rendered 3 of its 9), and the cell total below
 * cannot see that alone: one surface can lose a quarter of all cells and the total still
 * passes. 75% of the counts measured 2026-11-23 in headless Chrome (in the comments),
 * rounded down, except under four controls, where that would let a surface lose one, so
 * the floor is the full count. Raise one here and in `surfaceInteractiveFloor` in
 * `tests/sop/webview-architecture-rules.exemptions.json` together.
 */
const SURFACE_INTERACTIVE_FLOOR = {
    wizard: 6, // measured 9
    dashboard: 10, // 14
    configure: 2, // 2
    sidebar: 5, // 7
    projectsList: 6, // 9
    aiOverview: 2, // 2
    integrations: 7, // 10
    dataInstaller: 3, // 4
    siteAccess: 3, // 3
};

/**
 * The fewest cells a run over EVERY surface may capture (a cell is one element in one
 * state: rest, hover, focus or active). Under it, surfaces mounted part of themselves, and
 * a clean diff would mean nothing. (A state that stopped being applied is caught separately,
 * below: each state must change some element from rest.) The interactive
 * elements counted 60 across the nine surfaces on 2026-11-23 (240 cells); this is 75% of
 * that, as `capture.js` sets its element floors. Raise it here and `interactionCells` in
 * `tests/sop/webview-architecture-rules.exemptions.json` together when surfaces gain
 * controls; `stylesheet-bundles.test.ts` holds the two equal.
 */
const INTERACTION_CELL_FLOOR = 180;

/**
 * Kill transitions before forcing anything.
 *
 * `CSS.forcePseudoState` changes which rules match INSTANTLY; a transitioned
 * property then takes its duration to arrive, and `getComputedStyle` reads
 * whatever value the animation happens to be at. So the fingerprint of a
 * transitioned element is a function of how long the previous await took — the
 * same build compared against itself moves.
 *
 * Measured 2026-09-09, on the .dashboard-* migration cycle: two runs of the SAME
 * bundle disagreed about `sidebar|0` (background rgb(0,0,0) vs rgb(1,1,1)), and a
 * clean move was reported as changing `dashboard|7` at focus and active — the
 * captured values were ~10% and ~0% through a 200ms lift. Re-measured with the
 * transition disabled, all 36 dashboard cells were byte-identical across the move.
 * A false positive is the one failure mode that makes an instrument worse than
 * none, because the response to it is to revert correct work.
 *
 * Unlayered `!important` so it beats our layered rules (ADR-018's own trap), and
 * `transition` is not one of the properties captured, so removing it cannot hide
 * a real change.
 */
const FREEZE_TRANSITIONS = `
    *, *::before, *::after {
        transition: none !important;
        animation: none !important;
    }
`;

/**
 * Prove the browser reached OUR server before capturing anything.
 *
 * `host.docker.internal:<port>` can be answered by an unrelated app inside the
 * container while the local bind succeeded — so a running server, a clean
 * `lsof`, and a page that renders are all consistent with never having reached
 * the harness at all. Every fetch then returns someone else's 404: the surface
 * does not mount, no element responds to a forced pseudo-state, and the failure
 * reads as a broken instrument.
 *
 * That misreading is on the record. The 2026-09-09 note in SKILL.md concluded
 * `CSS.forcePseudoState` "does not take through that session" and marked the
 * interaction route unavailable. Forcing works — re-verified 2026-09-10 against
 * a trivial page AND the real sidebar, where all six elements respond. What had
 * failed was the port.
 *
 * The check was documented as a manual step for two days and skipped both times
 * it mattered, so it lives HERE now, where it cannot be forgotten.
 *
 * @param {import('playwright').Page} page
 * @param {string} base   e.g. http://host.docker.internal:31427
 * @param {string} sentinel  the value serve.sh printed as VR_SENTINEL
 */
async function assertServerIsOurs(page, base, sentinel) {
    if (!sentinel) {
        throw new Error(
            'no sentinel given. Run serve.sh and pass the VR_SENTINEL it prints — ' +
            'without it a capture cannot tell your harness from another app on the ' +
            'same port, and a clean result would mean nothing.'
        );
    }
    await page.goto(`${base}/sentinel.txt?cb=${Date.now()}`);
    const got = (await page.evaluate(() => document.body.innerText)).trim();
    if (got !== sentinel) {
        throw new Error(
            `${base} is NOT your harness — /sentinel.txt returned ${JSON.stringify(got.slice(0, 120))}, ` +
            `expected ${JSON.stringify(sentinel)}. Something else answers this port from inside the ` +
            `browser container. Re-run serve.sh for a new port; do not debug the harness.`
        );
    }
}

/**
 * Refuse to be mistaken for the whole instrument.
 *
 * THE FAILURE THIS EXISTS FOR, 2026-09-10. A day of CSS work was verified with
 * this file and this file alone. Interaction states are the SUPPLEMENT; the
 * resting fingerprint in `capture.js` is the base, and it is the one that sees a
 * label's width, a box's padding, a rule that stopped applying. A dashboard
 * regression — Spectrum's label padding eating 19px of a 96px tile once
 * `box-sizing: border-box` began applying — is invisible to every hover, focus
 * and active state, and it reached a release spot-check because running half the
 * instrument looked exactly like running it.
 *
 * A doc could not fix that: the skill already said which was which. So the check
 * lives at the point of the mistake, and it is a refusal rather than a warning —
 * a warning is a thing you read after you have already decided you are done.
 *
 * Pass `allowWithoutResting: true` to work on interactions deliberately and on
 * their own. That is a decision, and it has to be typed.
 */
async function assertRestingCaptureExists(page, base, sentinel) {
    await page.goto(`${base}/records.json?cb=${Date.now()}`);
    const raw = await page.evaluate(() => document.body.innerText);
    let kinds = [];
    try {
        kinds = (JSON.parse(raw).kinds) || [];
    } catch {
        throw new Error(
            `${base}/records.json did not return JSON. An older serve.sh served the harness with ` +
            '`python3 -m http.server`, which has no recording endpoint — restart it with the ' +
            'current serve.sh so captures leave a record.'
        );
    }
    if (!kinds.includes('resting')) {
        throw new Error(
            'NO RESTING CAPTURE has been recorded against this harness (sentinel ' +
            `${JSON.stringify(sentinel)}; recorded kinds: ${JSON.stringify(kinds)}).\n\n` +
            'Interaction states are the SUPPLEMENT, not the verification. Run capture.js\'s ' +
            'capture() first — it is what sees widths, padding and rules that stopped applying, ' +
            'and it is what a resting-state regression shows up in.\n\n' +
            'On 2026-09-10 a dashboard CSS regression shipped to a release spot-check because ' +
            'only this half was run.\n\n' +
            'Deliberately working on interactions alone? Pass allowWithoutResting: true.'
        );
    }
}

async function captureInteractions(page, {
    surfaces = SURFACES, base, sentinel, theme = 'dark', width = 1280,
    allowWithoutResting = false,
} = {}) {
    await assertServerIsOurs(page, base, sentinel);
    if (!allowWithoutResting) await assertRestingCaptureExists(page, base, sentinel);
    const unfloored = surfaces.filter((s) => !(s in SURFACE_INTERACTIVE_FLOOR));
    if (unfloored.length > 0) {
        throw new Error(`no interactive floor for ${unfloored.join(', ')} — add one to SURFACE_INTERACTIVE_FLOOR.`);
    }
    const out = {};
    for (const surface of surfaces) {
        await page.goto(`${base}/h.html?b=${surface}&t=${theme}&cb=${Date.now()}${Math.random()}`);
        // Settled, not a fixed 3.5s (owner, 2026-11-04: the waits made a capture take over half
        // an hour): mounted, and the element count unchanged for four looks 100ms apart, as
        // `capture.js`'s `settle` reads a surface. A surface that never settles is read at 3.5s.
        await page
            .waitForFunction(
                () => {
                    const root = document.getElementById('root');
                    if (!root || root.children.length === 0) return false;
                    const count = document.getElementsByTagName('*').length;
                    const seen = window;
                    seen.__vrSteady = seen.__vrLast === count ? (seen.__vrSteady || 0) + 1 : 0;
                    seen.__vrLast = count;
                    return seen.__vrSteady >= 4;
                },
                null,
                { polling: 100, timeout: 3500 },
            )
            .catch(() => undefined);

        // AFTER the surface has mounted and settled, not before: freezing during
        // mount would also freeze whatever entrance animation the fixture needs to
        // finish, and the rest fingerprint would be of a half-arrived surface.
        await page.addStyleTag({ content: FREEZE_TRANSITIONS });
        // The CSS freeze does not reach a Web Animations API animation, which no
        // stylesheet declares and no `!important` can outrank. `capture.js` pins
        // those through the harness's `__FREEZE__`; this did not, and one sidebar
        // tile kept drifting by a colour channel or two between runs of the SAME
        // build after the transition freeze had removed every other disagreement.
        await page.evaluate(() => { if (window.__FREEZE__) window.__FREEZE__(); });

        const cdp = await page.context().newCDPSession(page);
        await cdp.send('DOM.enable');
        await cdp.send('CSS.enable');
        const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
            nodeId: root.nodeId,
            selector: INTERACTIVE,
        });

        if (nodeIds.length < SURFACE_INTERACTIVE_FLOOR[surface]) {
            await cdp.detach();
            throw new Error(
                `${surface}: ${nodeIds.length} interactive elements (floor ` +
                `${SURFACE_INTERACTIVE_FLOOR[surface]}) — the surface did not mount, or mounted only ` +
                `part of itself. Re-run; do not diff this.`
            );
        }

        const read = (i) =>
            page.evaluate(
                ([idx, props, sel]) => {
                    // Re-pin before every read: forcing a state can START an
                    // animation, so freezing once at mount is not enough.
                    if (window.__FREEZE__) window.__FREEZE__();
                    const el = document.querySelectorAll(sel)[idx];
                    if (!el) return null;
                    const cs = getComputedStyle(el);
                    return {
                        label:
                            (el.getAttribute('aria-label') || el.textContent || '')
                                .trim()
                                .slice(0, 32) || `<${el.tagName.toLowerCase()}>`,
                        v: props.map((p) => cs.getPropertyValue(p)).join('|'),
                    };
                },
                [i, PROPS, INTERACTIVE]
            );

        for (let i = 0; i < nodeIds.length; i++) {
            const rest = await read(i);
            if (!rest) continue;
            out[`${surface}|${i}|rest`] = `${rest.label}\t${rest.v}`;
            for (const state of STATES) {
                await cdp.send('CSS.forcePseudoState', {
                    nodeId: nodeIds[i],
                    forcedPseudoClasses: [state],
                });
                const got = await read(i);
                await cdp.send('CSS.forcePseudoState', { nodeId: nodeIds[i], forcedPseudoClasses: [] });
                if (got) out[`${surface}|${i}|${state}`] = `${got.label}\t${got.v}`;
            }
        }
        await cdp.detach();
    }
    // The floor applies to a full run only: a run over some surfaces is a choice, not a
    // failure. Checked before the record, so a run under it is never written as evidence.
    const cells = Object.keys(out).length;
    const fullRun = SURFACES.every((s) => surfaces.includes(s));
    if (fullRun && cells < INTERACTION_CELL_FLOOR) {
        throw new Error(
            `interaction run captured ${cells} cells (floor ${INTERACTION_CELL_FLOOR}) — surfaces ` +
            `mounted part of themselves. Re-run; do not diff this.`
        );
    }
    // A full run: each forced state must change at least one element from its resting
    // values. Forcing that silently does nothing still returns a value for every read, so
    // only a difference from rest proves the state was applied. Full runs only: a single
    // surface may genuinely respond to no forced state (the sidebar's recorded gap).
    const changedFromRest = (st) =>
        Object.entries(out).some(([k, v]) => k.endsWith(`|${st}`) && v !== out[k.replace(/\|[a-z]+$/, '|rest')]);
    const unapplied = fullRun ? STATES.filter((st) => !changedFromRest(st)) : [];
    if (unapplied.length > 0) {
        throw new Error(
            `interaction run: forcing ${unapplied.join(', ')} changed no element from rest — ` +
            `the state was not applied. Re-run; do not diff this.`
        );
    }
    // Record this run too, so `records.json` shows what was actually measured
    // rather than only what was measured first. Not fatal: a capture that ran is
    // a real capture, and losing it to a bookkeeping failure would be worse.
    await page.evaluate(async (body) => {
        try {
            await fetch('/record', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
        } catch { /* an older serve.sh has no POST; the refusal above already says so */ }
    }, {
        kind: 'interaction',
        sentinel,
        surfaces,
        themes: [theme],
        widths: [width],
        cells,
        note: allowWithoutResting ? 'ran with allowWithoutResting' : null,
    });
    return out;
}

/** Diff two interaction captures; returns the cells that moved, named by property. */
function diffInteractions(before, after) {
    const moved = [];

    // A SURFACE WITH A DIFFERENT ELEMENT COUNT INVALIDATES THE WHOLE COMPARISON,
    // and saying so is the only useful answer. Keys are `surface|index|state`, so
    // one element more or fewer shifts every index after it and every later cell
    // reads as changed. On 2026-09-09 the integrations surface rendered 9
    // interactive elements in a session's FIRST capture and 3 in every one after —
    // 36 phantom differences, none of them real, and the report named none of them
    // as a count problem. `capture.js`'s own diff has always refused this way; this
    // one silently mis-aligned instead.
    const perSurface = (o) => {
        const c = new Map();
        for (const k of Object.keys(o)) {
            const s = k.split('|')[0];
            c.set(s, (c.get(s) ?? 0) + 1);
        }
        return c;
    };
    const a = perSurface(before);
    const b = perSurface(after);
    const mismatched = [...a.keys()].filter((s) => a.get(s) !== (b.get(s) ?? 0));
    if (mismatched.length) {
        return mismatched.map((s) => ({
            key: s,
            note: `element count ${a.get(s) / 4} -> ${(b.get(s) ?? 0) / 4} — the surface rendered differently, so NOTHING here is comparable. Re-run; do not read the cells.`,
        }));
    }

    for (const key of Object.keys(before)) {
        if (!(key in after)) {
            moved.push({ key, note: 'MISSING from the later capture' });
            continue;
        }
        if (before[key] === after[key]) continue;
        const [label, a] = before[key].split('\t');
        const b = after[key].split('\t')[1];
        const av = a.split('|'), bv = b.split('|');
        moved.push({
            key,
            label,
            changed: PROPS.map((p, i) => (av[i] !== bv[i] ? `${p}: ${av[i]} -> ${bv[i]}` : null)).filter(Boolean),
        });
    }
    for (const key of Object.keys(after)) {
        if (!(key in before)) moved.push({ key, note: 'NEW in the later capture' });
    }
    return moved;
}

/**
 * CONTROL — run before trusting a capture.
 *
 * Proves the forcing mechanism actually does something: if NO element on a surface
 * responds to a forced state, either CDP is not reaching the page or the surface
 * did not mount, and a clean interaction diff would mean nothing. Verified
 * 2026-09-08 on the dashboard: the "All Projects" button's background moves
 * rgb(48,48,48) -> rgb(75,75,75) under forced hover.
 */
function assertForcingWorks(capture) {
    const bySurface = {};
    for (const [key, val] of Object.entries(capture)) {
        const [surface, idx, state] = key.split('|');
        if (state === 'rest') continue;
        const rest = capture[`${surface}|${idx}|rest`];
        if (rest && rest !== val) bySurface[surface] = (bySurface[surface] || 0) + 1;
    }
    const responsive = Object.keys(bySurface).length;
    if (responsive === 0) {
        throw new Error(
            'no element on any surface responded to a forced pseudo-state — the forcing ' +
            'mechanism is not working, and a clean diff here would be meaningless.'
        );
    }
    return { surfacesWithResponsiveElements: responsive, perSurface: bySurface };
}
