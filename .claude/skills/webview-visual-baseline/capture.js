/**
 * Capture a computed-style fingerprint of every webview surface (PL-21 / ADR-018).
 *
 * Run this INSIDE a browser already pointed at the harness — it is the body of a
 * `browser_evaluate` call, not a node script, because the driver today is the
 * MCP Playwright browser. See README.md for the whole procedure.
 *
 *     const before = await capture();      // baseline
 *     // ... change CSS, rebuild, refresh bundles ...
 *     const after  = await capture();
 *     diff(before, after)                  // empty === behaviour-preserving
 *
 * WHAT A FINGERPRINT IS. Every element from `body`, keyed by structural path,
 * with every computed property in PROPS. Not a screenshot: exact string equality, no pixel
 * tolerance, no font drift — and it catches cascade and specificity changes,
 * which is what this codebase's CSS failures actually are.
 */

/**
 * MOTION, captured separately because the harness freezes it.
 *
 * These are appended to every fingerprint line AFTER `PROPS`, so `diff` names
 * them like any other property. They are read with the CSS freeze lifted — see
 * `captureSurface` — because under it they all read `0s`, and `0s` is exactly
 * what a failed `var()` produces. A fingerprint that cannot tell "this animation
 * was retimed" from "this animation died" is not covering motion.
 *
 * Added 2026-09-10, after 84 duration literals were converted to Spectrum's
 * scale and the fingerprint could not see one of them.
 */
const MOTION_PROPS = [
    'transition-duration', 'transition-timing-function', 'transition-property',
    'animation-duration', 'animation-timing-function', 'animation-name',
    'animation-iteration-count',
];

const PROPS = [
    'color', 'background-color', 'font-size', 'font-weight', 'padding', 'margin',
    'display', 'position', 'width', 'height', 'border', 'flex-direction',
    'align-items', 'justify-content', 'opacity', 'text-align',
    // Added after auditing ADR-018: 467 declarations live in these, 108 of them
    // carrying `!important`, and the original 16-property list could not see any
    // of them — so an `!important` sweep would have reported clean either way.
    'box-shadow', 'border-radius', 'z-index', 'transform', 'overflow', 'outline', 'gap',
    // Added 2026-09-08 by PL-21 phase 2. The audit found three duplicated utility
    // classes whose two definitions genuinely disagree, and one of them is
    // `.letter-spacing-05`. With letter-spacing uncaptured, deleting the losing
    // definition produced an empty diff — the instrument reporting clean because it
    // was not looking, which is the exact failure the 23rd property was added to
    // stop. `text-transform` and `line-height` join it: `.text-uppercase` is
    // duplicated the same way, and a unitless line-height moves whenever font-size
    // does, so capturing font-size without it tells half the story.
    'letter-spacing', 'text-transform', 'line-height',
];

/**
 * Each surface's floor: a cell under it did not mount, or mounted part of itself. See
 * the throw in captureSurface for why a floor exists.
 *
 * One number per surface, because the surfaces differ by a factor of four and a single
 * floor of 20 let a wizard that rendered half its 108 elements through. Each is 75% of
 * the surface's count, measured 2026-11-23 in headless Chrome against this harness (the
 * same in both themes and all three widths): low enough that a design change of a few
 * elements does not trip it, high enough that a partial mount does. When a surface
 * renders more, raise its floor here and in `surfaceElementFloor` in
 * `tests/sop/webview-architecture-rules.exemptions.json`; `stylesheet-bundles.test.ts`
 * holds the two equal.
 */
const SURFACE_ELEMENT_FLOOR = {
    wizard: 81, // measured 108
    dashboard: 85, // 114
    configure: 22, // 30
    sidebar: 39, // 52
    projectsList: 69, // 93
    aiOverview: 22, // 30
    integrations: 64, // 86
    dataInstaller: 36, // 49
    siteAccess: 39, // 53
};

const SURFACES = [
    'wizard', 'dashboard', 'configure', 'sidebar',
    'projectsList', 'aiOverview', 'integrations', 'dataInstaller', 'siteAccess',
];

/**
 * The two axes the fingerprint was blind to until 2026-09-08 (PL-47 steps 2-3).
 *
 * THEMES, AND WHY THE POINT IS THE OPPOSITE OF WHAT IT LOOKS LIKE. PL-47 assumed
 * the extension inherits the user's VS Code theme. It does not: `WebviewApp` and
 * the sidebar entry both force `vscode-dark` onto the body, and the owner
 * confirmed on 2026-09-08 that imposing one theme on every user is deliberate.
 *
 * So this axis is not a light/dark regression check. It is a guard that the
 * IMPOSITION HOLDS. VS Code still supplies its own `--vscode-*` variables from
 * whatever theme the user picked, and our CSS reads some of them, so a light-theme
 * user is where the imposed theme could leak. Measured on the dashboard the same
 * day: 68 app elements, byte-identical colours under both — the imposition holds
 * today, and a diff between the two theme captures is what would show it slipping.
 *
 * The harness reads `?t=` and applies real VS Code palettes — see its comment for
 * why high contrast is absent.
 *
 * WIDTHS. VS Code panels resize, and the capture ran at 1280 only. 420 is the
 * load-bearing one: the root CLAUDE.md records that Spectrum's Flex constrains at
 * 450px, which is a bug class a single-width capture is structurally incapable of
 * seeing. 900 is a normal editor column; 1280 is the historical baseline, kept so
 * old fingerprints stay comparable.
 */
const THEMES = ['dark', 'light'];
const WIDTHS = [420, 900, 1280];

/**
 * The LONGEST a surface is waited for. It used to be the wait itself, 2600ms for every load, so a
 * run of 54 loads spent two and a half minutes asleep before reading anything, and a throttled tab
 * stretched that past half an hour (owner, 2026-11-04). A surface is now read once it has SETTLED
 * (`settle`), which is usually well under a second; this cap is what a surface that never settles
 * gets, and the per-cell floor still refuses one that never mounted.
 */
const SETTLE_MS = 2600;

/** How often a loading surface is looked at, and how many looks in a row must agree. */
const POLL_MS = 100;
const STEADY_POLLS = 4;

/** How many surfaces load at once. Each is its own iframe with its own document, so they do not share state. */
const CONCURRENCY = 4;

/**
 * Wait until a surface has settled: mounted, its fonts loaded, and its element count unchanged for
 * `STEADY_POLLS` looks in a row (the fixtures answer asynchronously, so a surface grows for a few
 * hundred milliseconds after it first paints). Capped at `SETTLE_MS`.
 */
async function settle(frame) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const started = Date.now();
    let last = -1;
    let steady = 0;
    while (Date.now() - started < SETTLE_MS) {
        await wait(POLL_MS);
        const doc = frame.contentDocument;
        const root = doc && doc.getElementById('root');
        if (!root || root.children.length === 0) continue;
        const count = doc.getElementsByTagName('*').length;
        steady = count === last ? steady + 1 : 0;
        last = count;
        if (steady >= STEADY_POLLS) {
            if (doc.fonts) await doc.fonts.ready;
            return;
        }
    }
}

/** Run `work` over `items`, at most `limit` at a time, keeping the results in item order. */
async function inPool(items, limit, work) {
    const results = new Array(items.length);
    let next = 0;
    const runner = async () => {
        while (next < items.length) {
            const i = next++;
            results[i] = await work(items[i]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runner));
    return results;
}

async function captureSurface(bundle, theme = 'dark', width = 1280) {
    // Before loading anything: a surface with no floor (a new one, or a misspelling) is
    // refused, so it cannot skip the floor check at the end.
    if (!(bundle in SURFACE_ELEMENT_FLOOR)) {
        throw new Error(`capture ${bundle}: no element floor for this surface — add one to SURFACE_ELEMENT_FLOOR.`);
    }
    const frame = document.createElement('iframe');
    frame.style.cssText = `width:${width}px;height:900px;border:0;position:absolute;left:-9999px`;
    // CACHE-BUST, or the browser serves the previous build and a before/after
    // comparison silently compares a build against ITSELF. The harness forwards
    // `cb` to the bundle URL for the same reason.
    frame.src = `/h.html?b=${bundle}&t=${theme}&cb=${Date.now()}${Math.floor(Math.random() * 1e6)}`;
    document.body.appendChild(frame);
    await settle(frame);

    const doc = frame.contentDocument;
    const win = frame.contentWindow;

    // MOTION FIRST, with the freeze lifted. Read under the freeze,
    // `transition-duration` is `0s` for everything the freeze can reach — which
    // is indistinguishable from a `var()` that failed, and a failed var is the
    // one motion regression worth catching. `__MOTION__` switches the freeze
    // sheet off for this read alone and switches it back.
    const motion = new Map();
    const readMotion = () => {
        const visit = (el, path) => {
            const cs = win.getComputedStyle(el);
            motion.set(path, MOTION_PROPS.map((p) => cs.getPropertyValue(p)).join('|'));
            [...el.children].forEach((child, i) => visit(child, `${path}/${i}`));
        };
        visit(doc.body, '');
    };
    if (win.__MOTION__) win.__MOTION__(readMotion);
    else readMotion();

    // CONTROL: with the freeze off, a real surface has SOME motion. All-zero
    // means the freeze did not lift and every motion value is a false `0s`,
    // which would report a killed animation as no change at all.
    const moving = [...motion.values()].filter((v) => !/^0s\|/.test(v)).length;
    if (moving === 0) {
        throw new Error(
            `capture ${bundle}@${theme}@${width}: no element has a non-zero duration ` +
            `with the freeze lifted — __MOTION__ is not working, and a clean motion ` +
            `diff would be meaningless.`
        );
    }

    // Pin animations before reading the rest. The CSS freeze alone is not enough:
    // `.animate-pulse` is `!important` inside `@layer theme`, and a layered
    // `!important` beats an unlayered one — ADR-018 §1, biting the instrument
    // built to help fix it.
    if (win.__FREEZE__) win.__FREEZE__();

    const lines = [];
    const walk = (el, path) => {
        const cs = win.getComputedStyle(el);
        const rest = PROPS.map((p) => cs.getPropertyValue(p)).join('|');
        lines.push(`${path}\t${el.tagName}\t${rest}|${motion.get(path) ?? ''}`);
        [...el.children].forEach((child, i) => walk(child, `${path}/${i}`));
    };
    walk(doc.body, '');

    frame.remove();

    // PER-CELL FLOOR. `assertHarnessFaithful()` checks the dashboard ONCE, at the
    // start of a run, so an individual cell that fails to mount is recorded as a
    // legitimate fingerprint. On 2026-09-08 a baseline captured wizard@dark@1280
    // with SIX elements against its usual 105 and the diff reported it as a moved
    // element — visible only because the count changed. The dangerous direction is
    // the quiet one: a cell that under-renders in BOTH captures compares identical
    // and reports clean. So each surface has its own floor (SURFACE_ELEMENT_FLOOR);
    // a surface without one was refused at the top of this function.
    if (lines.length < SURFACE_ELEMENT_FLOOR[bundle]) {
        throw new Error(
            `capture ${bundle}@${theme}@${width} produced ${lines.length} elements ` +
            `(floor ${SURFACE_ELEMENT_FLOOR[bundle]}) — the surface did not mount, or mounted only ` +
            `part of itself. Re-run; do not diff this.`
        );
    }

    return lines;
}

/**
 * Every CSS property a change TOUCHES must be in PROPS, or the diff cannot see it.
 *
 * Pass the CSS text being removed or edited. Added 2026-09-08 after two blind
 * spots in one day: letter-spacing was not captured, so deleting a
 * letter-spacing rule produced an empty diff that proved nothing. Reasoning about
 * whether the fingerprint covers a change is exactly the step that failed; this
 * makes it a check.
 */
function assertPropertiesCovered(cssText) {
    const declared = new Set(
        [...cssText.matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:/g)].map((m) => m[1])
    );
    const blind = [...declared].filter((p) => !PROPS.includes(p));
    if (blind.length) {
        throw new Error(
            `the fingerprint does not capture: ${blind.join(', ')}. ` +
            `Add them to PROPS before trusting a diff of this change.`
        );
    }
    return { covered: [...declared] };
}

/**
 * FAITHFULNESS CONTROL — run before trusting any capture.
 *
 * An unmounted or unstyled harness produces a clean-looking fingerprint full of
 * inherited defaults, and a diff against it reports a screenful of regressions
 * that do not exist. Abort rather than report.
 */
async function assertHarnessFaithful(sentinel) {

    // FIRST: is this even our server? `host.docker.internal:<port>` can be
    // answered by an unrelated app inside the browser container while the local
    // bind succeeded — every fetch then returns someone else's 404, the app
    // never mounts, and the checks below report a broken harness instead of a
    // wrong port. That misdiagnosis is on the record twice (2026-09-08 read as
    // "the theme switch is inert"; 2026-09-09 as "forcePseudoState does not
    // work"). It was a documented manual step and was skipped both times, so it
    // runs here now.
    //
    // A sentinel is REQUIRED. Skipping it silently is the failure being fixed.
    if (!sentinel) {
        throw new Error(
            'capture() needs the sentinel serve.sh printed (VR_SENTINEL). Without it a ' +
            'clean fingerprint cannot be distinguished from one taken of another app.'
        );
    }
    const got = (await (await fetch(`/sentinel.txt?cb=${Date.now()}`)).text()).trim();
    if (got !== sentinel) {
        throw new Error(
            `this is NOT your harness — /sentinel.txt returned ${JSON.stringify(got.slice(0, 120))}, ` +
            `expected ${JSON.stringify(sentinel)}. Re-run serve.sh for a new port.`
        );
    }

    const frame = document.createElement('iframe');
    frame.style.cssText = 'width:1280px;height:900px;border:0;position:absolute;left:-9999px';
    frame.src = `/h.html?b=dashboard&cb=ctl${Date.now()}`;
    document.body.appendChild(frame);
    await settle(frame);
    const doc = frame.contentDocument, win = frame.contentWindow;

    const problems = [];
    if (doc.getElementById('root').children.length === 0) problems.push('app did not MOUNT');

    // A Spectrum variable must resolve somewhere, or every themed rule is dead.
    let themed = null;
    for (const el of doc.querySelectorAll('*')) {
        if (win.getComputedStyle(el).getPropertyValue('--spectrum-global-color-orange-600').trim()) {
            themed = el;
            break;
        }
    }
    if (!themed) problems.push('no Spectrum theme scope — themed rules will read as broken');

    // And one of OUR rules must apply.
    const padded = doc.querySelector('.page-container-padded');
    if (padded && win.getComputedStyle(padded).paddingLeft === '0px') {
        problems.push('our stylesheets are not applying');
    }
    if (win.__FIXTURE_ERROR__) problems.push(`fixtures failed to load: ${win.__FIXTURE_ERROR__}`);

    frame.remove();

    // THE THEME AXIS NEEDS ITS OWN CONTROL, and it is the one most worth having.
    // If `?t=light` silently did nothing, every light capture would be byte-equal
    // to its dark twin, every theme diff would be empty, and the run would report
    // "no theme-dependent bugs" — a false all-clear that looks exactly like a
    // clean result. So: load the same surface twice and require the rendered
    // background to actually differ.
    const bg = async (theme) => {
        const f = document.createElement('iframe');
        f.style.cssText = 'width:900px;height:600px;border:0;position:absolute;left:-9999px';
        f.src = `/h.html?b=dashboard&t=${theme}&cb=ctl${theme}${Date.now()}`;
        document.body.appendChild(f);
        await settle(f);
        const v = f.contentWindow.getComputedStyle(f.contentDocument.body).backgroundColor;
        f.remove();
        return v;
    };
    const [darkBg, lightBg] = await Promise.all([bg('dark'), bg('light')]);
    if (darkBg === lightBg) {
        problems.push(`theme switch is INERT — dark and light both render ${darkBg}`);
    }

    if (problems.length) throw new Error('HARNESS NOT FAITHFUL: ' + problems.join('; '));
    return `harness faithful (dark ${darkBg} vs light ${lightBg})`;
}

/**
 * Capture every surface, at every theme and width.
 *
 * Keys are `surface@theme@width`, so `diff()` needs no change: it compares by key
 * and a cell present in one capture and missing from the other is reported as
 * such. A full run is one load per surface, theme and width, at the settle time
 * above, so budget a couple of minutes; pass a narrower matrix while iterating on
 * one surface.
 */
async function capture({ surfaces = SURFACES, themes = THEMES, widths = WIDTHS, sentinel } = {}) {
    // Before any load: a surface with no floor (new, or misspelled) is refused here.
    const unfloored = surfaces.filter((s) => !(s in SURFACE_ELEMENT_FLOOR));
    if (unfloored.length > 0) {
        throw new Error(`no element floor for ${unfloored.join(', ')} — add one to SURFACE_ELEMENT_FLOOR.`);
    }
    await assertHarnessFaithful(sentinel);
    const cells = [];
    for (const s of surfaces) for (const t of themes) for (const w of widths) cells.push([s, t, w]);
    const lines = await inPool(cells, CONCURRENCY, ([s, t, w]) => captureSurface(s, t, w));
    const out = {};
    cells.forEach(([s, t, w], i) => {
        out[`${s}@${t}@${w}`] = lines[i];
    });
    await recordCapture('resting', { sentinel, surfaces, themes, widths, capture: out });
    return out;
}

/**
 * Tell the harness server this capture happened, so it can write the record.
 *
 * WHY. Until 2026-09-10 a capture left NO trace: the fingerprint came back in a
 * tool result and vanished, so nothing downstream could answer "was a baseline
 * taken for this change?" That is what let a dashboard CSS regression reach a
 * release spot-check — the interaction capture had been run and the resting one
 * had not, and the two were indistinguishable after the fact.
 *
 * DELIBERATELY NOT FATAL. A capture that succeeded is still a real capture, and
 * throwing here would turn a bookkeeping failure into a lost measurement. It
 * returns the server's answer so a caller can see the record was written; the
 * ABSENCE of a record is what `captureInteractions` refuses on, which is the
 * check that has teeth.
 */
async function recordCapture(kind, { sentinel, surfaces, themes, widths, capture: cells, note }) {
    const body = {
        kind,
        sentinel,
        surfaces: surfaces || [],
        themes: themes || [],
        widths: widths || [],
        cells: cells ? Object.keys(cells).length : null,
        elements: cells
            ? Object.values(cells).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0)
            : null,
        note: note || null,
    };
    try {
        const res = await fetch('/record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const json = await res.json();
        if (!res.ok) return { recorded: false, error: json && json.error };
        return { recorded: true, ...json };
    } catch (err) {
        // An older serve.sh (plain http.server) has no POST. Say so plainly rather
        // than looking like the capture failed.
        return { recorded: false, error: String(err && err.message ? err.message : err) };
    }
}

/** Diff two captures; returns the moved elements, named by property. */
function diff(before, after) {
    const moved = [];
    for (const surface of Object.keys(before)) {
        const a = before[surface], b = after[surface];
        if (!b) { moved.push({ surface, note: 'MISSING from the later capture' }); continue; }
        if (a.length !== b.length) {
            moved.push({ surface, note: `element count ${a.length} -> ${b.length}` });
            continue;
        }
        for (let i = 0; i < a.length; i++) {
            if (a[i] === b[i]) continue;
            const [path, tag, av] = a[i].split('\t');
            const bv = b[i].split('\t')[2];
            const before_ = av.split('|'), after_ = bv.split('|');
            const changed = [...PROPS, ...MOTION_PROPS]
                .map((p, k) => (before_[k] !== after_[k] ? `${p}: ${before_[k]} -> ${after_[k]}` : null))
                .filter(Boolean);
            moved.push({ surface, tag, path, changed });
        }
    }
    return moved;
}

/**
 * WCAG COLOUR CONTRAST — the one accessibility rule jsdom cannot judge.
 *
 * `tests/core/ui/accessibility.test.tsx` runs axe on every render in the jest
 * suite and explicitly DISABLES `color-contrast`, because jsdom has no layout or
 * paint and therefore no rendered colour to measure. This is the other half: the
 * same rule, in a real browser, against the real built bundle.
 *
 * Requires `axe.min.js` staged beside the harness (see SKILL.md step 2). Injected
 * into each iframe rather than into the harness itself, so an ordinary fingerprint
 * capture stays untouched by a 500KB script.
 *
 * Contrast is measured at the DARK theme only by default, and that is not laziness:
 * the extension imposes `vscode-dark` on every user deliberately, so the dark
 * rendering is the only one a person actually sees. Pass a theme to check that the
 * imposition has not slipped.
 */
async function auditContrast({ surfaces = SURFACES, theme = 'dark', width = 1280 } = {}) {
    const out = {};
    for (const bundle of surfaces) {
        const frame = document.createElement('iframe');
        frame.style.cssText = `width:${width}px;height:900px;border:0;position:absolute;left:-9999px`;
        frame.src = `/h.html?b=${bundle}&t=${theme}&cb=ax${Date.now()}${Math.floor(Math.random() * 1e6)}`;
        document.body.appendChild(frame);
        await settle(frame);

        const doc = frame.contentDocument, win = frame.contentWindow;
        if (win.__FREEZE__) win.__FREEZE__();

        // Inject axe INTO the frame: it must run in the same document whose
        // computed colours it is measuring.
        await new Promise((res, rej) => {
            const sc = doc.createElement('script');
            sc.src = '/axe.min.js';
            sc.onload = res;
            sc.onerror = () => rej(new Error('axe.min.js not staged beside the harness'));
            doc.head.appendChild(sc);
        });

        const res = await win.axe.run(doc.getElementById('root'), {
            runOnly: { type: 'rule', values: ['color-contrast'] },
        });

        out[`${bundle}@${theme}@${width}`] = {
            violations: res.violations.map((v) => ({
                impact: v.impact,
                nodes: v.nodes.map((n) => ({
                    target: n.target.join(' '),
                    summary: (n.failureSummary || '').split('\n').filter(Boolean).slice(-1)[0] || '',
                })),
            })),
            // A zero with nothing checked is not a pass. axe reports what it could
            // not decide separately, and both matter.
            passes: res.passes.length,
            incomplete: res.incomplete.length,
        };
        frame.remove();
    }
    return out;
}
