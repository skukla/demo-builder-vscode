/**
 * removalConsequence — what the Remove dialog adds after its first line, a line each: for the mesh, plain "loses
 * its endpoint" by default, and, when the project's demo needs the mesh, that its storefront
 * stops working; for the ERP integration and its ERPs, what goes with them.
 */

import { deriveMeshCard } from '@/features/dashboard/ui/components/integrations/integrationCardModel';
import { removalConsequence } from '@/features/dashboard/ui/components/integrations/removalConsequence';

const meshCard = deriveMeshCard({ color: 'green', text: 'Deployed' }, 'deployed', undefined, false, 'eds-commerce-mesh');

describe('removalConsequence — the mesh', () => {
    it('says the storefront loses its endpoint', () => {
        expect(removalConsequence(meshCard)).toEqual(['Your storefront loses its API Mesh endpoint until you deploy a new mesh.']);
    });

    it("says the demo stops working when the project's demo needs the mesh", () => {
        expect(removalConsequence({ ...meshCard, neededByDemo: true })).toEqual([
            "This demo needs the API Mesh, and without it the storefront won't work.",
        ]);
    });
});

// Removal undoes the ERP integration's store setup first, and says so before the click
// (2026-10-19: removing it had left 139 tags, the attribute on 12 sets and the preparation).
describe('removalConsequence — the ERP integration and its ERPs', () => {
    const link = { id: 'demo-erp', name: 'Tailspin ERP', typeBadge: 'ERP', status: 'deployed', statusLabel: 'Deployed', dotVariant: 'success' } as const;
    const base = { ...meshCard, isMesh: false, linked: { cards: [link] } };

    it('says the integration undoes its store setup in Commerce first', () => {
        const lines = removalConsequence(base);
        expect(lines).toContain('It first undoes its store setup in Commerce: the ERP tags on products and what the demo setup applied.');
        expect(lines).toContain('That includes erp_owner on the attribute sets Demo Builder added it to.');
    });

    it("says an ERP clears its products' tags", () => {
        expect(removalConsequence({ ...base, isSystem: true, typeBadge: 'ERP' })).toContain("It first clears its products' ERP tags in Commerce.");
    });

    it('says each consequence as a short line of its own', () => {
        const lines = removalConsequence({ ...base, installation: { label: 'Installed', failed: false } }) ?? [];
        expect(lines).toEqual([
            'It also removes Tailspin ERP, with its records.',
            'It first undoes its store setup in Commerce: the ERP tags on products and what the demo setup applied.',
            'That includes erp_owner on the attribute sets Demo Builder added it to.',
            'It does not clear a listing under Apps > App Management in Commerce Admin. If you associated it there, unassociate it first.',
        ]);
        // The fullest case: no sentence in it runs past about 20 words (owner, 2026-11-02).
        for (const sentence of lines.flatMap((line) => line.split(/(?<=\.) /))) {
            expect(sentence.split(' ').length).toBeLessThanOrEqual(20);
        }
    });

    it('says an ERP removed on its own is sent no more orders', () => {
        expect(removalConsequence({ ...base, isSystem: true, typeBadge: 'ERP', removesAlone: true })).toContain(
            'It also deletes its records, and Tailspin ERP stops sending it orders.',
        );
    });

    // AB-85: no ERP words for a system that is not one.
    it('CONTROL: a system of another type, and its integration, say only what goes with them', () => {
        const pim = { ...base, linked: { cards: [{ ...link, name: 'Acme PIM', typeBadge: 'PIM' }] } };
        expect(removalConsequence(pim)).toEqual(['It also removes Acme PIM, with its records.']);

        const hub = { ...base, isSystem: true, typeBadge: 'PIM', linked: { cards: [{ ...link, name: 'Hub', typeBadge: 'Integration' }] } };
        expect(removalConsequence(hub)).toEqual(['It also deletes its records and removes Hub.']);
        expect(removalConsequence({ ...hub, removesAlone: true })).toEqual(['It also deletes its records, and Hub stops using it.']);
    });

    // The removal undoes it whatever the integration serves (`undoErpSetup`), so the dialog says so.
    it('says the demo setup is undone for an integration with no ERP that applied some', () => {
        const step = { id: 'price-scope', title: 'Price Scope', why: 'w', where: 'Admin', state: 'done', checkable: true } as const;
        const pim = { ...base, linked: { cards: [{ ...link, name: 'Acme PIM', typeBadge: 'PIM' }] } };
        expect(removalConsequence({ ...pim, setupChecklist: [{ ...step, setupApplied: true }] })).toEqual([
            'It also removes Acme PIM, with its records.',
            'It first undoes what its demo setup applied in Commerce.',
        ]);
        expect(removalConsequence({ ...pim, setupChecklist: [step] })).toEqual(['It also removes Acme PIM, with its records.']);
    });

    it('CONTROL: says nothing of it for an integration with no ERP', () => {
        expect(removalConsequence({ ...meshCard, isMesh: false })).toBeUndefined();
    });
});
