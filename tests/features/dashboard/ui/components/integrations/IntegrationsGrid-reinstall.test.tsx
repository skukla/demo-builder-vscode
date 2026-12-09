/**
 * IntegrationsGrid — Reinstall in Commerce (AB-13, step 4): a confirm that
 * opens by itself when an update ends in a refused upgrade, and a menu item for
 * as long as the reinstall is still needed.
 */

import { act, screen, within } from '@testing-library/react';
import { getClient, openPanel, renderCards, resetGridMocks, setupUser } from './IntegrationsGrid.testUtils';
import type { IntegrationCardModel } from '@/core/ui/components/integrations/integrationCardModel.types';

function erpCard(needsReinstall: boolean): IntegrationCardModel {
    return {
        id: 'erp-integration',
        isMesh: false,
        name: 'ERP integration',
        kindLabel: 'Pre-built',
        status: 'deployed',
        statusLabel: 'Deployed',
        dotVariant: 'success',
        urlLabel: 'App URL',
        menuActions: needsReinstall ? ['reinstall', 'redeploy', 'remove'] : ['redeploy', 'remove'],
        canRename: false,
        installation: needsReinstall
            ? { label: 'Needs reinstall', failed: true, needsReinstall: true }
            : { label: 'Installed', failed: false },
    };
}

const reinstallDialog = () => screen.queryByRole('dialog', { name: /^reinstall .* in commerce\?$/i });

beforeEach(() => {
    resetGridMocks();
});

describe('IntegrationsGrid — reinstall', () => {
    it('opens the confirm by itself when an update ends in a refused upgrade', () => {
        const { setCards } = renderCards([erpCard(false)]);
        expect(reinstallDialog()).toBeNull();

        act(() => setCards([erpCard(true)]));

        const dialog = reinstallDialog();
        expect(dialog).not.toBeNull();
        expect(dialog).toHaveAttribute('data-status', 'warning');
        expect(dialog).toHaveTextContent('Commerce would not upgrade ERP integration in place, so this removes it from Commerce and installs the version already deployed.');
        expect(dialog).toHaveTextContent('may reset its saved settings to their defaults.');
        expect(within(dialog!).getByRole('button', { name: /^reinstall$/i })).toHaveAttribute('data-variant', 'negative');
        expect(getClient().postMessage).not.toHaveBeenCalledWith('reinstallAppBuilderComponent', expect.anything());
    });

    it('stays quiet for a refusal that was already there when the screen opened', () => {
        const { setCards } = renderCards([erpCard(true)]);

        act(() => setCards([erpCard(true)]));

        expect(reinstallDialog()).toBeNull();
    });

    it('confirming runs the reinstall in the screen\'s progress modal, by the id', async () => {
        const user = setupUser();
        const { setCards } = renderCards([erpCard(false)]);
        act(() => setCards([erpCard(true)]));

        await user.click(within(reinstallDialog()!).getByRole('button', { name: /^reinstall$/i }));

        // Pressed on a screen, it narrates in that screen's modal, never a notification.
        expect(getClient().postMessage).toHaveBeenCalledWith('reinstallAppBuilderComponent', {
            id: 'erp-integration',
            progress: 'modal',
        });
        expect(screen.getByRole('dialog', { name: 'Reinstalling ERP integration in Commerce' })).toBeInTheDocument();
    });

    it('SAFETY: closing the confirm posts nothing', async () => {
        const user = setupUser();
        const { setCards } = renderCards([erpCard(false)]);
        act(() => setCards([erpCard(true)]));

        await user.click(within(reinstallDialog()!).getByRole('button', { name: /^cancel$/i }));

        expect(getClient().postMessage).not.toHaveBeenCalledWith('reinstallAppBuilderComponent', expect.anything());
    });

    it('the menu item opens the same confirm while the reinstall is needed', async () => {
        const user = setupUser();
        renderCards([erpCard(true)]);
        const panel = await openPanel(user, 'ERP integration', 'Deployed');

        await user.click(within(panel).getByRole('button', { name: /^reinstall in commerce$/i }));

        expect(reinstallDialog()).not.toBeNull();
        expect(getClient().postMessage).not.toHaveBeenCalledWith('reinstallAppBuilderComponent', expect.anything());
    });
});

function stoppedCard(reason?: string): IntegrationCardModel {
    const card = { ...erpCard(false), componentId: 'erp-integration-key' };
    return reason
        ? { ...card, removalStopped: reason, statusLabel: 'Removal stopped', menuActions: ['redeploy', 'remove', 'remove-anyway'] }
        : card;
}

const REASON = 'Nothing was removed. ERP integration could not be uninstalled from Commerce (timed out).';
const removeAnywayDialog = () => screen.queryByRole('dialog', { name: /^remove .* anyway\?$/i });

describe('IntegrationsGrid — remove anyway', () => {
    it('opens the confirm by itself when a removal stops, with its reason', () => {
        const { setCards } = renderCards([stoppedCard()]);

        act(() => setCards([stoppedCard(REASON)]));

        expect(removeAnywayDialog()).toHaveTextContent(REASON);
        expect(removeAnywayDialog()).toHaveTextContent('Removing anyway undeploys ERP integration and leaves the subscriptions in Commerce.');
        expect(getClient().postMessage).not.toHaveBeenCalled();
    });

    it('confirming removes with force, by the component id', async () => {
        const user = setupUser();
        const { setCards } = renderCards([stoppedCard()]);
        act(() => setCards([stoppedCard(REASON)]));

        await user.click(within(removeAnywayDialog()!).getByRole('button', { name: /^remove anyway$/i }));

        // Pressed on a screen, it narrates in that screen's modal, never a notification.
        expect(getClient().postMessage).toHaveBeenCalledWith('removeAppBuilderComponent', {
            id: 'erp-integration-key',
            force: true,
            progress: 'modal',
        });
        expect(screen.getByRole('dialog', { name: 'Removing ERP integration' })).toBeInTheDocument();
    });

    it('the menu opens it for a stop that predates the screen; closing posts nothing', async () => {
        const user = setupUser();
        renderCards([stoppedCard(REASON)]);
        expect(removeAnywayDialog()).toBeNull();
        const panel = await openPanel(user, 'ERP integration', 'Removal stopped');

        await user.click(within(panel).getByRole('button', { name: /^remove anyway$/i }));
        await user.click(within(removeAnywayDialog()!).getByRole('button', { name: /^cancel$/i }));

        expect(removeAnywayDialog()).toBeNull();
        expect(getClient().postMessage).not.toHaveBeenCalled();
    });
});

// A mesh whose delete Adobe refused stops like an integration (AB-99). Its Remove Anyway must
// reach the removal: the mesh branch treats every other verb as "deploy".
describe('IntegrationsGrid — remove anyway on the API Mesh card', () => {
    const MESH_REASON = 'API Mesh was not deleted from the Adobe workspace Stage: the delete did not go through.';
    function stoppedMesh(): IntegrationCardModel {
        return {
            id: 'mesh',
            isMesh: true,
            name: 'API Mesh',
            kindLabel: 'API Mesh',
            status: 'deployed',
            statusLabel: 'Removal stopped',
            dotVariant: 'warning',
            urlLabel: 'Endpoint',
            menuActions: ['redeploy', 'remove', 'remove-anyway'],
            componentId: 'commerce-mesh',
            canRename: false,
            removalStopped: MESH_REASON,
        };
    }

    it('confirming removes the mesh with force and never deploys it', async () => {
        const user = setupUser();
        const onDeployMesh = jest.fn();
        renderCards([stoppedMesh()], { onDeployMesh });
        const panel = await openPanel(user, 'API Mesh', 'Removal stopped');

        await user.click(within(panel).getByRole('button', { name: /^remove anyway$/i }));
        const dialog = removeAnywayDialog();
        expect(dialog).toHaveTextContent(MESH_REASON);
        expect(dialog).not.toHaveTextContent('subscriptions in Commerce');
        await user.click(within(dialog!).getByRole('button', { name: /^remove anyway$/i }));

        expect(onDeployMesh).not.toHaveBeenCalled();
        expect(getClient().postMessage).toHaveBeenCalledWith('removeAppBuilderComponent', {
            id: 'commerce-mesh',
            force: true,
            progress: 'modal',
        });
    });
});
