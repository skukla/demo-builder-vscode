/**
 * useIntegrationCards — the integrations screen's unfiltered card list.
 *
 * Moved out of IntegrationsScreen (EDS-8, 2026-10-08). The screen's own suites
 * still drive it end to end through the live channels; this pins the derivation
 * directly: where the mesh card goes, when it is withheld, which inputs make it
 * busy, and that the row-status pushes reach the cards.
 */

import { webviewClientHandlers } from '../../../../helpers/webviewClientMock';
import { act, renderHook } from '@testing-library/react';
import {
    useIntegrationCards,
    type IntegrationCardsSource,
} from '@/features/dashboard/ui/integrationsSurface/useIntegrationCards';
import type { IntegrationCardModel } from '@/features/dashboard/ui/components/integrations/integrationCardModel';
import type { StatusDisplay } from '@/features/dashboard/ui/hooks/dashboardStatusTypes';
import type { AppBuilderComponentCatalogEntry } from '@/types/appBuilderComponents';
import type { AppBuilderComponentState } from '@/types/base';

const EMPTY_CATALOG: AppBuilderComponentCatalogEntry[] = [];

const DEPLOYED: AppBuilderComponentState = {
    kind: 'integration',
    status: 'deployed',
    source: { owner: 'acme', repo: 'erp-sync' },
};

const MESH: AppBuilderComponentState = {
    kind: 'mesh',
    status: 'deployed',
    source: { owner: 'acme', repo: 'mesh' },
};

const MESH_DISPLAY: StatusDisplay = { color: 'green', text: 'Deployed' };

function source(overrides: Partial<IntegrationCardsSource> = {}): IntegrationCardsSource {
    return {
        components: { a: DEPLOYED },
        catalog: EMPTY_CATALOG,
        meshStatusDisplay: null,
        meshStatus: undefined,
        isTransitioning: false,
        ...overrides,
    };
}

function ids(cards: Array<{ id: string }>): string[] {
    return cards.map((card) => card.id);
}

beforeEach(() => {
    webviewClientHandlers.clear();
});

describe('useIntegrationCards', () => {
    it('lists one card per integration while the project has no mesh status', () => {
        const { result } = renderHook(() => useIntegrationCards(source()));

        expect(ids(result.current)).toStrictEqual(['a']);
    });

    it('puts the mesh card first once a mesh status arrives', () => {
        const input = source({
            components: { a: DEPLOYED, mesh1: MESH },
            meshStatusDisplay: MESH_DISPLAY,
            meshStatus: 'deployed',
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        expect(ids(result.current)).toStrictEqual(['mesh', 'a']);
        // ONE lookup names the mesh for both the card and its Remove.
        expect(result.current[0].componentId).toBe('mesh1');
    });

    it('marks the mesh card when the demo needs it, so its Remove says what that costs', () => {
        const input = source({
            components: { mesh1: MESH },
            meshStatusDisplay: MESH_DISPLAY,
            meshStatus: 'deployed',
            meshNeededByDemo: true,
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        expect(result.current[0].neededByDemo).toBe(true);
    });

    it('leaves the mesh card unmarked when the demo does not need it', () => {
        const input = source({ components: { mesh1: MESH }, meshStatusDisplay: MESH_DISPLAY, meshStatus: 'deployed' });
        const { result } = renderHook(() => useIntegrationCards(input));

        expect(result.current[0]).not.toHaveProperty('neededByDemo');
    });

    it('offers the mesh menu on a settled, idle mesh', () => {
        const input = source({
            components: { mesh1: MESH },
            meshStatusDisplay: MESH_DISPLAY,
            meshStatus: 'deployed',
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        expect(result.current[0].menuActions).toStrictEqual(['redeploy', 'remove']);
    });

    it.each([
        ['a deploy is in flight', { meshStatus: 'deploying' as const }],
        ['the mesh is being checked', { meshStatus: 'checking' as const }],
        ['the project is transitioning', { meshStatus: 'deployed' as const, isTransitioning: true }],
    ])('withholds the mesh menu while %s', (_label, busy) => {
        const input = source({
            components: { mesh1: MESH },
            meshStatusDisplay: MESH_DISPLAY,
            ...busy,
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        expect(result.current[0].menuActions).toStrictEqual([]);
    });

    it("never adds a second card for the mesh's own row status", () => {
        const input = source({
            components: { mesh1: MESH },
            meshStatusDisplay: MESH_DISPLAY,
            meshStatus: 'deployed',
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        act(() =>
            webviewClientHandlers.get('appBuilderComponentStatusUpdate')?.({
                id: 'mesh1',
                status: 'deploying',
            }),
        );

        expect(ids(result.current)).toStrictEqual(['mesh']);
    });

    it('lets a row-status push for an unseen add synthesize its card when there is no mesh card', () => {
        const { result } = renderHook(() => useIntegrationCards(source()));

        act(() =>
            webviewClientHandlers.get('appBuilderComponentStatusUpdate')?.({
                id: 'new-one',
                status: 'deploying',
            }),
        );

        expect(ids(result.current)).toStrictEqual(['a', 'new-one']);
    });

    it('keeps the same list across renders when nothing it reads changed', () => {
        const input = source();
        const { result, rerender } = renderHook(() => useIntegrationCards(input));
        const first = result.current;

        rerender();

        expect(result.current).toBe(first);
    });

    // AB-11: the App Management step names what the SC picks there, from the destination
    // this screen shows; an integration in a workspace of its own names that workspace.
    it("names the Adobe project and the integration's own workspace in the App Management step", () => {
        const erp: AppBuilderComponentState = {
            kind: 'integration',
            status: 'deployed',
            source: { owner: 'skukla', repo: 'commerce-erp-integration' },
            workspace: { id: '1', name: 'TailspinERP1', title: 'Tailspin ERP' },
        };
        const input = source({
            components: { 'erp-integration': erp },
            destination: { projectTitle: 'Acme Tailspin', workspaceTitle: 'Production' },
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        const step = result.current[0].setupChecklist?.find((item) => item.id === 'app-management-listing');
        expect(step?.enter).toStrictEqual(['Acme Tailspin', 'Tailspin ERP']);
    });

    it('names the destination workspace for an integration with no workspace of its own', () => {
        const input = source({
            components: { 'erp-integration': DEPLOYED },
            destination: { projectTitle: 'Acme Tailspin', workspaceTitle: 'Production' },
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        const step = appManagementStep(result.current[0]);
        expect(step?.enter).toStrictEqual(['Acme Tailspin', 'Production']);
    });

    it('keeps the App Management step, with nothing to name, before a destination is known', () => {
        const input = source({ components: { 'erp-integration': DEPLOYED } });
        const { result } = renderHook(() => useIntegrationCards(input));

        const step = appManagementStep(result.current[0]);
        expect(step).toBeDefined();
        expect(step).not.toHaveProperty('enter');
    });

    it("names the destination on an add's pending card, which has no record yet", () => {
        const input = source({
            components: {},
            destination: { projectTitle: 'Acme Tailspin', workspaceTitle: 'Production' },
        });
        const { result } = renderHook(() => useIntegrationCards(input));

        act(() =>
            webviewClientHandlers.get('appBuilderComponentStatusUpdate')?.({
                id: 'erp-integration',
                status: 'deploying',
            }),
        );

        expect(ids(result.current)).toStrictEqual(['erp-integration']);
        expect(appManagementStep(result.current[0])?.enter).toStrictEqual([
            'Acme Tailspin',
            'Production',
        ]);
    });

    it('shows the mesh card from its status alone while the project holds no mesh record yet', () => {
        const input = source({ meshStatusDisplay: MESH_DISPLAY, meshStatus: 'deploying' });
        const { result } = renderHook(() => useIntegrationCards(input));

        expect(ids(result.current)).toStrictEqual(['mesh', 'a']);
        expect(result.current[0].componentId).toBeUndefined();
    });
});

/** The App Management step of a card's demo setup checklist. */
function appManagementStep(card: IntegrationCardModel) {
    return card.setupChecklist?.find((item) => item.id === 'app-management-listing');
}
