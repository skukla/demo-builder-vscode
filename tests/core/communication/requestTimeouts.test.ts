/**
 * REQUEST_TIMEOUTS coverage
 *
 * The frontend's default request budget is 30s (`FRONTEND_TIMEOUTS.REQUEST_TIMEOUT`);
 * anything slower must appear in the backend `REQUEST_TIMEOUTS` map, which sends a
 * `__timeout_hint__` to extend it. A message missing from that map fails in the most
 * confusing way available: the UI reports "Request timeout: <type>" while the
 * extension log shows the work SUCCEEDING moments later.
 *
 * That is exactly what shipped — `list-org-console-apis` (wizard) was budgeted at
 * 180s while its dashboard twin `listConsoleApis` was not, so a 35.2s catalog fetch
 * timed out in the Manage APIs modal and returned 96 services in the log
 * (2026-07-31). This suite reads the map from SOURCE so a new slow message, or a new
 * twin of an existing one, has to be listed.
 */

import * as fs from 'fs';
import * as path from 'path';

const SOURCE = path.join(
    __dirname,
    '../../../src/core/communication/webviewCommunicationManager.ts'
);

/** The message types the REQUEST_TIMEOUTS map budgets. */
function budgetedTypes(): Set<string> {
    const source = fs.readFileSync(SOURCE, 'utf8');
    const start = source.indexOf('const REQUEST_TIMEOUTS');
    const end = source.indexOf('};', start);
    expect(start).toBeGreaterThan(-1);
    const body = source.slice(start, end);
    // Keys appear quoted ('get-projects') or bare (listConsoleApis) — prettier
    // unquotes any key that is a valid identifier, so match both forms.
    return new Set(
        [...body.matchAll(/^\s*(?:'([^']+)'|([A-Za-z_$][\w$]*)):\s*TIMEOUTS\./gm)].map(
            (m) => m[1] ?? m[2]
        )
    );
}

describe('REQUEST_TIMEOUTS', () => {
    it('budgets something (guards against a vacuous suite)', () => {
        expect(budgetedTypes().size).toBeGreaterThan(5);
    });

    // The three that shipped un-budgeted, named so the regression is legible.
    // The setup guide's check: its first request reads the workspace credential, and one
    // retried read put it past 30s while the extension went on to save the result (2026-10-01).
    it('budgets the demo setup check checkSetupSteps', () => {
        expect([...budgetedTypes()]).toContain('checkSetupSteps');
    });

    // The prerequisites check answers once every tool has been checked (PL-129).
    it.each(['check-prerequisites', 'continue-prerequisites'])('budgets %s', (type) => {
        expect([...budgetedTypes()]).toContain(type);
    });

    // PL-101: a Finish Setup check reads GitHub and the live site (15s a file) or the store with
    // the project's credential, so it budgets as the integrations' check does.
    it('budgets the Finish Setup check checkFinishSetupSteps', () => {
        expect([...budgetedTypes()]).toContain('checkFinishSetupSteps');
    });

    // Add another ERP's store read: a credential plus every product in the store. On
    // Tailspin it outran 30s, and the dialog said the store could not be read while the
    // extension was still reading it (2026-10-18).
    it('budgets the Add another ERP store read getErpOwnershipOptions', () => {
        expect([...budgetedTypes()]).toContain('getErpOwnershipOptions');
    });

    // An export answers inline: the service's runs up to 300s, and an ACO pack reads every
    // product once per store view picked (datapack-engine step 14 item 19).
    it('budgets the export start-datapack-export', () => {
        expect([...budgetedTypes()]).toContain('start-datapack-export');
    });

    // The pack's Admin step Check (datapack-engine step 12): the sign-in, the org check, the
    // project's Commerce credential and two store reads, the credential path
    // getErpOwnershipOptions reads. Unbudgeted, a Check pressed live showed no answer while the
    // extension went on to write one into the install record (2026-10-30, DI-5).
    it('budgets the pack step Check check-datapack-setup-step', () => {
        expect([...budgetedTypes()]).toContain('check-datapack-setup-step');
    });

    it.each(['listConsoleApis', 'addConsoleApis', 'setConsoleApis'])(
        'budgets the dashboard console-API message %s',
        (type) => {
            expect([...budgetedTypes()]).toContain(type);
        }
    );

    // These bound an SDK attempt (SDK_ENTITY_FETCH, 10s) and THEN fall back to the
    // `aio` CLI, so the slow path is the sum of both — 30s timed out on work that
    // would have completed (2026-07-31, the destination picker).
    it.each(['get-projects', 'get-workspaces'])('budgets the entity fetch %s past 30s', (type) => {
        expect([...budgetedTypes()]).toContain(type);
    });

    // The sign-in message AWAITS a browser flow (human think-time + 2FA), so the
    // 30s default cannot cover it. A second sign-in message, `reAuthenticate`, once
    // shipped unbudgeted beside it (2026-07-31); it was deleted 2026-11-18, when every
    // screen's Sign In became `authenticate`, and its budget row must go with it.
    it('budgets the browser sign-in, and only the one sign-in message', () => {
        expect([...budgetedTypes()]).toContain('authenticate');
        expect([...budgetedTypes()]).not.toContain('reAuthenticate');
    });

    // The Code Sync check is fast ONLY when the caller passes `skipTrigger`.
    // "Check Again" does not, so on a repo Helix has never indexed the handler
    // triggers a real code sync and polls it for up to TIMEOUTS.LONG. Unbudgeted,
    // the frontend gave up at 30s and rendered "couldn't verify" over a sync that
    // was still running — and the gate on that step reads that verdict.
    it('budgets the Code Sync check for the path that triggers a sync', () => {
        expect([...budgetedTypes()]).toContain('check-github-app');
    });

    // Every Adobe-console call routes through getServicesForOrg or a subscribe PUT,
    // both measured well past the 30s default. If a twin exists for one, it exists
    // for the other.
    it('budgets BOTH the wizard and dashboard catalog fetches', () => {
        const budgeted = budgetedTypes();

        expect(budgeted.has('list-org-console-apis')).toBe(true);
        expect(budgeted.has('listConsoleApis')).toBe(true);
    });

    // The shareable-demo dialogs (2026-09-14). A zip import took 30.6s of host work
    // on a 3,475-file storefront, AFTER the file picker, so the dialog reported a
    // timeout while the repository was created; the retry then met "name already
    // exists". Reads wait for GitHub, Remove waits on two confirmations, and Export
    // waits on a save dialog and an archive download. Adding a demo and changing a
    // project's source only write settings and the project since the copy went
    // (step 11), so they take the default budget.
    it.each([
        'import-storefront-zip',
        'exportDemoBundle',
        'probe-shared-demo',
        'forget-added-demo',
        'getDemoPackagePreview',
        'saveDemoPackage',
        'removeDemoPackage',
    ])('budgets the shareable-demo message %s past 30s', (type) => {
        expect([...budgetedTypes()]).toContain(type);
    });
});
