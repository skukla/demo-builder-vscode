/**
 * IntegrationsGrid Tests — detail panel, dispatch, dialogs, rename, add
 * (integrations grid, Step 7 — the cutover)
 *
 * The interaction half of the grid: the detail panel it opens, the ONE handleAction
 * switch that turns a card model into an id-scoped message or a mesh callback,
 * the two dialogs it hosts as single shared instances (remove-confirm and
 * Manage APIs — both ported from the retired AppBuilderComponentsList suite),
 * in-panel rename, and the add flow.
 *
 * Composition and the live push channels live in IntegrationsGrid.test.tsx;
 * the shared harness in IntegrationsGrid.testUtils.tsx.
 *
 * Strict TDD: written BEFORE the component exists.
 */

import { screen, within, waitFor } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import {
    card,
    DEPLOYED_INTEGRATION,
    getClient,
    MESH_COMPONENT,
    openPanel,
    renderGrid,
    resetGridMocks,
    setupUser,
    twoDeployed,
} from './IntegrationsGrid.testUtils';
import { plain } from '@/core/utils/plainText';

/** One deployed custom integration (non-catalog id ⇒ renamable). */
function oneDeployed() {
    return { 'custom-app': { ...DEPLOYED_INTEGRATION } };
}

beforeEach(() => {
    resetGridMocks();
});

describe('IntegrationsGrid actions', () => {
    describe('detail panel open/close', () => {
        it('opens the detail panel on card click', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            const panel = await openPanel(user, 'custom-app', 'Deployed');
            expect(panel).toBeInTheDocument();
        });

        it('closes the panel on ✕', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            const panel = await openPanel(user, 'custom-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /close details/i }));

            expect(screen.queryByLabelText('custom-app details')).not.toBeInTheDocument();
        });

        it('a face affordance does NOT open the panel (stop-propagation containment)', async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': { ...DEPLOYED_INTEGRATION, status: 'not-deployed' },
                },
            });

            const tile = card('custom-app', 'Not deployed');
            await user.click(within(tile).getByRole('button', { name: /^deploy$/i }));

            // The flyout stays shut. The progress modal opening is the point of
            // the Deploy (PL-59), so the check names the flyout, not any dialog.
            expect(
                screen.queryByRole('dialog', { name: 'custom-app details' })
            ).not.toBeInTheDocument();
            expect(getClient().postMessage).toHaveBeenCalledWith('deployAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
        });
    });

    describe('action dispatch (the ONE handleAction switch)', () => {
        it('routes the card-face Deploy to deployAppBuilderComponent', async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': { ...DEPLOYED_INTEGRATION, status: 'not-deployed' },
                },
            });

            const tile = card('custom-app', 'Not deployed');
            await user.click(within(tile).getByRole('button', { name: /^deploy$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('deployAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
        });

        it('routes panel Redeploy to redeployAppBuilderComponent', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            const panel = await openPanel(user, 'custom-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /^redeploy$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('redeployAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
        });

        it('routes an error card Retry to deployAppBuilderComponent', async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': { ...DEPLOYED_INTEGRATION, status: 'error' },
                },
            });

            const tile = card('custom-app', 'Deploy failed');
            await user.click(within(tile).getByRole('button', { name: /^retry$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('deployAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
        });

        // PL-139: a failure a retry cannot get past opens the SC's AI instead of deploying again.
        it("routes an error card's Fix with AI to fixOperationWithAi, deploying nothing", async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': {
                        ...DEPLOYED_INTEGRATION,
                        status: 'error',
                        error: plain('Adobe refused the deploy.'),
                        retryable: false,
                    },
                },
            });

            const tile = card('custom-app', 'Deploy failed');
            expect(within(tile).queryByRole('button', { name: /^retry$/i })).not.toBeInTheDocument();
            await user.click(within(tile).getByRole('button', { name: /^fix with ai$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('fixOperationWithAi', {
                failureTitle: "Couldn't Deploy custom-app",
                reason: 'Adobe refused the deploy.',
            });
            expect(getClient().postMessage).not.toHaveBeenCalledWith('deployAppBuilderComponent', expect.anything());
        });

        it('routes a card with a recorded update to updateAppBuilderComponent, not a bare redeploy', async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': {
                        ...DEPLOYED_INTEGRATION,
                        updateAvailable: { commit: 'abc123', checkedAt: '2026-09-17T00:00:00Z' },
                    },
                },
            });

            const tile = card('custom-app', 'Update needed');
            await user.click(within(tile).getByRole('button', { name: /^update$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('updateAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
            expect(getClient().postMessage).not.toHaveBeenCalledWith(
                'redeployAppBuilderComponent',
                expect.anything()
            );
        });

        it('routes Install into Commerce to installAppBuilderComponent (AB-5)', async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': {
                        ...DEPLOYED_INTEGRATION,
                        installation: { status: 'failed', detail: 'hands-back' },
                    },
                },
            });

            const tile = card('custom-app', 'Deployed');
            await user.click(
                within(tile).getByRole('button', { name: /^install into commerce$/i })
            );

            expect(getClient().postMessage).toHaveBeenCalledWith('installAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
        });

        it("routes the kebab's Open Commerce Admin to the dashboard tile's openAdminPanel", async () => {
            const user = setupUser();
            renderGrid({
                appBuilderComponents: {
                    'custom-app': {
                        ...DEPLOYED_INTEGRATION,
                        installation: { status: 'installed' },
                    },
                },
            });

            // The kebab is the ONE home of this verb since the flyout's install row
            // shrank to a line (2026-10-01); it used to be a link there too.
            const tile = card('custom-app', 'Deployed');
            await user.click(within(tile).getByRole('button', { name: /^open commerce admin$/i }));

            // A menu item closes as it is picked, so it asks for the "Opening a private browser"
            // notification while Chrome starts (owner, 2026-10-31).
            expect(getClient().postMessage).toHaveBeenCalledWith('openAdminPanel', { notify: true });
        });

        // Open moved from the card FACE to the kebab (a healthy card is calm), so
        // this is a menu item scoped to the tile now.
        // Open is the integration's Adobe workspace in the Developer Console (owner,
        // 2026-09-21) — the extension resolves which workspace from the id.
        it("routes the card's Open to the Developer Console, naming the integration", async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            const tile = card('custom-app', 'Deployed');
            await user.click(within(tile).getByRole('button', { name: 'Open in Developer Console' }));

            expect(getClient().postMessage).toHaveBeenCalledWith('openDevConsole', {
                componentId: 'custom-app',
            });
        });
    });

    describe('mesh card routing (mesh callbacks, never keyed messages)', () => {
        it('sends Update through the integration update when newer code is recorded', async () => {
            const user = setupUser();
            const { onDeployMesh } = renderGrid({
                withMesh: true,
                appBuilderComponents: {
                    'eds-accs-mesh': {
                        kind: 'mesh',
                        status: 'deployed',
                        source: { owner: 'skukla', repo: 'eds-accs-mesh', branch: 'main' },
                        updateAvailable: { commit: 'abc', checkedAt: '2026-11-01T00:00:00Z' },
                    },
                },
            });

            const tile = card('API Mesh', 'Update needed');
            await user.click(within(tile).getByRole('button', { name: /^update$/i }));

            expect(onDeployMesh).not.toHaveBeenCalled();
            expect(getClient().postMessage).toHaveBeenCalledWith('updateAppBuilderComponent', {
                progress: 'modal',
                id: 'eds-accs-mesh',
            });
        });

        it('routes the mesh panel Redeploy to onDeployMesh', async () => {
            const user = setupUser();
            const { onDeployMesh } = renderGrid({ withMesh: true });

            const panel = await openPanel(user, 'API Mesh', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /^redeploy$/i }));

            expect(onDeployMesh).toHaveBeenCalled();
            expect(getClient().postMessage).not.toHaveBeenCalledWith(
                'redeployAppBuilderComponent',
                expect.anything()
            );
        });

        // No mesh COMPONENT exists here (withMesh renders the peer card from mesh
        // status alone). removeAppBuilderComponent looks the entry up by id, so
        // offering Remove without one would confirm a guaranteed "not found".
        it('offers no Manage APIs, and no Remove without a mesh component', async () => {
            const user = setupUser();
            renderGrid({ withMesh: true });

            const panel = await openPanel(user, 'API Mesh', 'Deployed');

            expect(
                within(panel).queryByRole('button', { name: /manage apis/i })
            ).not.toBeInTheDocument();
            expect(
                within(panel).queryByRole('button', { name: /^remove$/i })
            ).not.toBeInTheDocument();
        });

        // The mesh's card id is the literal 'mesh'; the component it tears down is
        // keyed by its real id. Remove has to address the latter.
        it('removes the mesh by its REAL component id, not the card id', async () => {
            const user = setupUser();
            const { onDeployMesh } = renderGrid({
                withMesh: true,
                appBuilderComponents: {
                    'eds-accs-mesh': { ...MESH_COMPONENT },
                },
            });

            const panel = await openPanel(user, 'API Mesh', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /^remove$/i }));
            const dialog = screen.getByRole('dialog', { name: 'Remove API Mesh?' });
            await user.click(within(dialog).getByRole('button', { name: /^remove$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('removeAppBuilderComponent', {
                progress: 'modal',
                id: 'eds-accs-mesh',
            });
            // THE landmine: handleMeshAction treats every verb as "deploy", so a
            // Remove routed into the mesh branch would deploy the mesh instead.
            expect(onDeployMesh).not.toHaveBeenCalled();
        });

        // THE live regression (2026-08-04): a project with TWO mesh components
        // showed one mesh on the card and removed the other, because the card's
        // state and its id came from two different searches of the same map.
        // 'mesh' wins the canonical-key priority, so that is the one the card is
        // showing and the only one Remove may touch.
        it('removes the mesh the card is SHOWING when the project has two', async () => {
            const user = setupUser();
            renderGrid({
                withMesh: true,
                appBuilderComponents: {
                    'commerce-eds-mesh': { ...MESH_COMPONENT, status: 'error' },
                    mesh: { ...MESH_COMPONENT },
                },
            });

            const panel = await openPanel(user, 'API Mesh', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /^remove$/i }));
            const dialog = screen.getByRole('dialog', { name: 'Remove API Mesh?' });
            await user.click(within(dialog).getByRole('button', { name: /^remove$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('removeAppBuilderComponent', {
                progress: 'modal',
                id: 'mesh',
            });
            expect(getClient().postMessage).not.toHaveBeenCalledWith('removeAppBuilderComponent', {
                progress: 'modal',
                id: 'commerce-eds-mesh',
            });
        });

        it('warns that removing the mesh costs the storefront its endpoint', async () => {
            const user = setupUser();
            renderGrid({
                withMesh: true,
                appBuilderComponents: { 'eds-accs-mesh': { ...MESH_COMPONENT } },
            });

            const panel = await openPanel(user, 'API Mesh', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /^remove$/i }));

            expect(screen.getByText(/storefront loses its API Mesh endpoint/i)).toBeInTheDocument();
        });

        it('routes the needs-auth mesh Sign in to onSignIn', async () => {
            const user = setupUser();
            const { onSignIn } = renderGrid({
                withMesh: true,
                meshStatus: 'needs-auth',
                meshStatusText: 'Sign in required',
            });

            const tile = card('API Mesh', 'Sign in required');
            // Sign in is a kebab item like every other verb — no face button.
            await user.click(within(tile).getByRole('button', { name: /more actions/i }));
            // Scope to the menu: the CARD is role=button too, and its accessible
            // name contains "Sign in required" — querying globally clicks the card.
            const menu = within(tile).getByTestId('card-menu');
            await user.click(within(menu).getByRole('button', { name: /^sign in$/i }));

            expect(onSignIn).toHaveBeenCalled();
        });

        // A menu item has no disabled state, so an action you cannot take is
        // WITHHELD rather than shown greyed. That replaced a disabled face button.
        it('withholds every mesh action while a mesh operation is in flight', () => {
            renderGrid({
                withMesh: true,
                meshStatus: 'needs-auth',
                meshStatusText: 'Sign in required',
                isMeshActionDisabled: true,
            });

            const tile = card('API Mesh', 'Sign in required');
            // Nothing is offered, so the kebab itself does not render — there is
            // no menu to open and no greyed item to mistake for an available one.
            expect(
                within(tile).queryByRole('button', { name: /more actions/i })
            ).not.toBeInTheDocument();
            expect(
                within(tile).queryByRole('button', { name: /sign in/i })
            ).not.toBeInTheDocument();
        });
    });

    describe('remove confirmation guard (ported)', () => {
        async function openRemove(user: ReturnType<typeof userEvent.setup>) {
            const panel = await openPanel(user, 'custom-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /^remove$/i }));
        }

        it('opens a confirm dialog on Remove WITHOUT posting removeAppBuilderComponent', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            await openRemove(user);

            expect(screen.getByRole('dialog', { name: 'Remove custom-app?' })).toBeInTheDocument();
            expect(getClient().postMessage).not.toHaveBeenCalledWith(
                'removeAppBuilderComponent',
                expect.anything()
            );
        });

        it('posts removeAppBuilderComponent with the card id when confirmed', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            await openRemove(user);
            const dialog = screen.getByRole('dialog', { name: 'Remove custom-app?' });
            await user.click(within(dialog).getByRole('button', { name: /^remove$/i }));

            expect(getClient().postMessage).toHaveBeenCalledWith('removeAppBuilderComponent', {
                progress: 'modal',
                id: 'custom-app',
            });
        });

        it('SAFETY: cancelling the dialog never posts removeAppBuilderComponent', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            await openRemove(user);
            const dialog = screen.getByRole('dialog', { name: 'Remove custom-app?' });
            await user.click(within(dialog).getByRole('button', { name: /^cancel$/i }));

            expect(getClient().postMessage).not.toHaveBeenCalledWith(
                'removeAppBuilderComponent',
                expect.anything()
            );
        });
    });

    describe('Manage APIs shared modal (ported)', () => {
        it('renders the shared modal closed by default', () => {
            renderGrid({ appBuilderComponents: twoDeployed() });

            expect(screen.queryByTestId('manage-apis-modal')).not.toBeInTheDocument();
        });

        it('opens the ONE shared modal scoped to the acting card id', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: twoDeployed() });

            const panel = await openPanel(user, 'other-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /manage apis/i }));

            const modals = screen.getAllByTestId('manage-apis-modal');
            expect(modals).toHaveLength(1);
            expect(modals[0]).toHaveTextContent('other-app');
        });

        it("scopes the modal to the card's component id, and names it by DISPLAY name", async () => {
            // The grid used to pass the id as `componentName`, so the modal's copy
            // read "Manage Adobe API access for other-app". Both halves now travel:
            // the id scopes the write, the name is what the user reads.
            // A persisted display name that DIFFERS from the id — otherwise the two
            // are indistinguishable and the test proves nothing about which travelled.
            const user = setupUser();
            const components = twoDeployed();
            components['other-app'] = { ...components['other-app'], name: 'NetSuite Sync' };
            renderGrid({ appBuilderComponents: components });

            const panel = await openPanel(user, 'NetSuite Sync', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /manage apis/i }));

            const modal = screen.getByTestId('manage-apis-modal');
            expect(modal).toHaveAttribute('data-component-id', 'other-app');
            expect(modal).toHaveTextContent('NetSuite Sync');
            expect(modal).not.toHaveTextContent('managing: other-app');
        });

        it('clears the modal when its onClose fires', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: twoDeployed() });

            const panel = await openPanel(user, 'custom-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /manage apis/i }));
            await user.click(screen.getByRole('button', { name: /close-manage-apis/i }));

            expect(screen.queryByTestId('manage-apis-modal')).not.toBeInTheDocument();
        });
    });

    describe('in-panel rename', () => {
        it('requests renameAppBuilderComponent with the id AND the inline name', async () => {
            const user = setupUser();
            renderGrid({ appBuilderComponents: oneDeployed() });

            const panel = await openPanel(user, 'custom-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /rename custom-app/i }));
            const input = within(panel).getByRole('textbox');
            await user.clear(input);
            await user.type(input, 'Renamed App{Enter}');

            await waitFor(() => {
                expect(getClient().request).toHaveBeenCalledWith('renameAppBuilderComponent', {
                    id: 'custom-app',
                    name: 'Renamed App',
                });
            });
        });

        it('surfaces a rejected rename inline without closing the panel', async () => {
            const user = setupUser();
            getClient().request.mockResolvedValue({ success: false, error: 'Name already taken' });
            renderGrid({ appBuilderComponents: oneDeployed() });

            const panel = await openPanel(user, 'custom-app', 'Deployed');
            await user.click(within(panel).getByRole('button', { name: /rename custom-app/i }));
            const input = within(panel).getByRole('textbox');
            await user.clear(input);
            await user.type(input, 'Taken{Enter}');

            expect(await within(panel).findByRole('alert')).toHaveTextContent('Name already taken');
            expect(panel).toBeInTheDocument();
        });

        it('offers no rename for a CATALOG integration (id is a bundled catalog id)', async () => {
            const user = setupUser();
            // 'app-builder-shell' is the real bundled integration catalog id —
            // canRename keys off the BUNDLED catalog, not the passed-in one.
            renderGrid({
                appBuilderComponents: {
                    'app-builder-shell': {
                        kind: 'integration',
                        status: 'deployed',
                        source: { owner: 'skukla', repo: 'app-builder-shell' },
                    },
                },
            });

            const panel = await openPanel(user, 'app-builder-shell', 'Deployed');

            expect(
                within(panel).queryByRole('button', { name: /^rename/i })
            ).not.toBeInTheDocument();
        });
    });

    // The add card at the grid's end (PL-62) has its own suite:
    // IntegrationsGrid-addCard.test.tsx.
});
