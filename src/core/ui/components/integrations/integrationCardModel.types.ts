/**
 * The integration card's data contract — what a card face and any detail view
 * render, independent of where the data came from.
 *
 * Split out of `features/dashboard/.../integrationCardModel.ts` when the wizard
 * became a second producer. The DERIVATIONS stay in the dashboard: they read
 * `useDashboardStatus` and `@/features/app-builder/*`, which are live-project
 * concerns and have no meaning before a project is built. Only the shape is
 * shared, so a producer of pre-deploy cards and a producer of live cards render
 * through one component without either importing the other.
 *
 * @module core/ui/components/integrations/integrationCardModel.types
 */

import type { StatusDotVariant } from '@/core/ui/components/ui/StatusDot';
import type { DisplayStatus } from '@/core/ui/utils/statusVocabulary';
import type { PlainText } from '@/core/utils/plainText';
import type { SetupChecklistItem } from '@/types/appBuilderComponents';

/**
 * Card status vocabulary — an alias for the shared {@link DisplayStatus}, not a
 * second vocabulary behind a new name. It keeps the `CardStatus` spelling because
 * consumers on BOTH surfaces already write it that way.
 */
export type CardStatus = DisplayStatus;

/** Action identifiers dispatched by a host's single handleAction switch. */
export type CardAction =
    | 'deploy'
    | 'redeploy'
    | 'update'
    | 'retry'
    // A failed card's way on when deploying again cannot help (PL-139): opens the SC's AI on it.
    | 'fix-with-ai'
    | 'install'
    // Uninstall then install; offered only when Commerce refused an upgrade.
    | 'reinstall'
    | 'open-admin'
    | 'manage-apis'
    // Opens the integration's Settings modal (AB-21); only on one that has settings.
    | 'settings'
    // Opens the integration's demo setup guide (AB-26x); only on one that has setup steps.
    | 'setup-guide'
    | 'remove'
    | 'sign-in'
    // An integration: its Adobe workspace in the Developer Console. A system: its
    // own screen.
    | 'open'
    // A system card's fill from Commerce, and its reset of its records (the ERP's;
    // both run through the integration that uses it).
    | 'load-demo-data'
    | 'reset-records'
    // A system card's simulated downtime (AB-59), moved off the mock ERP's own Settings screen
    // so it never sits beside a real ERP setting.
    | 'simulate-downtime'
    // An ERP card's "Assign products" and its undo (AB-74).
    | 'assign-products'
    | 'undo-assignment'
    // The ERP integration's: add another ERP beside the ones it serves (AB-16).
    | 'add-erp'
    // After a removal stopped on a clean-up that did not finish: go ahead.
    | 'remove-anyway'
    // A blank-starter app: save it to its own GitHub repository (AB-1c), and the undo,
    // which deletes the repository Demo Builder made. Both confirm in the extension.
    | 'save-to-github'
    | 'delete-github-repo';

/** Everything a card face, drawer body, and drawer action bar render. */
export interface IntegrationCardModel {
    id: string;
    /** Why the last removal stopped, when it did; the card offers Remove anyway. */
    removalStopped?: string;
    /** The demo setup steps its catalog entry declares, with where the SC is on each. */
    setupChecklist?: SetupChecklistItem[];
    isMesh: boolean;
    /** On the mesh card: the project's demo needs it, so its Remove says what that costs. */
    neededByDemo?: boolean;
    name: string;
    kindLabel: string;
    /**
     * `owner/repo` — an identifier you can go look up, which is why the DETAIL
     * PANEL typesets it in mono. Not the card face: that renders no source line
     * at all (see `IntegrationCard`). This sentence said "the card" until
     * 2026-08-15 — it moved here verbatim from the dashboard, where it was
     * already describing a treatment the card had stopped applying.
     *
     * Absent on the mesh, which has no source repo. The hardcoded prose that
     * used to fill the slot ('GraphQL bridge · Adobe I/O') was a constant wearing
     * the identifier styling: it never varied by project or state, so it carried
     * no information, and the same string had already been cut from the detail
     * panel as decoration. Optional rather than a placeholder — a card with
     * nothing to say here renders no line at all.
     */
    sourceLine?: string;
    status: CardStatus;
    statusLabel: string;
    dotVariant: StatusDotVariant;
    message?: string;
    /** A failed card's recorded reason, in plain words: what Fix with AI tells the SC's AI (PL-139). */
    failure?: PlainText;
    /** A mesh card: its branch has newer code, so Update fetches it rather than redeploying. */
    hasNewerCode?: boolean;
    url?: string;
    urlLabel: 'Endpoint' | 'App URL' | 'Screen';
    apis?: string[];
    /**
     * The card's own kebab menu. Kept OFF the face so the at-most-one-affordance
     * rule survives: the face carries the urgent verb (Deploy / Update / Retry),
     * the menu carries the deliberate ones. Empty on the mesh (nothing about it
     * is editable) and while deploying.
     */
    menuActions: CardAction[];
    /**
     * True when the package locks this component into the build (a required
     * mesh in the wizard). The producer withholds Remove from `menuActions`;
     * this flag lets the subline say why. Dashboard cards never set it.
     */
    required?: boolean;
    /**
     * The keyed `appBuilderComponents` id to act on, when it differs from `id`.
     *
     * Only the mesh sets it. The mesh card's `id` is the literal `'mesh'` — a
     * stable grid identity that exists before any mesh is deployed — while the
     * component it removes is keyed by its real id (`eds-accs-mesh`). Removal
     * must address the latter; everything else addresses `id`.
     */
    componentId?: string;
    canRename: boolean;
    /**
     * The App Management install outcome (lifecycle 'app-management' apps
     * only) — the persisted `appBuilderComponents[id].installation` record,
     * display-ready. `failed` also drives the drawer's "Install into
     * Commerce" retry action, or "Reinstall in Commerce" when
     * `needsReinstall`. Absent on every other card, so no row renders.
     */
    installation?: {
        /** Display label: 'Installed' or 'Not installed'. */
        label: string;
        /** The hands-back line — present only when the install failed. */
        detail?: string;
        failed: boolean;
        /** Commerce refused an in-place upgrade; only a reinstall applies the new version. */
        needsReinstall?: boolean;
    };
    /**
     * The Commerce scope the mesh is DEPLOYED against, in display order.
     *
     * An attribute of the deployment, not a difference — which is why it is a
     * permanent row rather than a stale-only diff. Mesh cards only; integrations
     * have no Commerce scope. Absent when the deployed snapshot carries no codes
     * (a mesh deployed before this shipped, or never deployed at all).
     */
    commerceScope?: CommerceScopePart[];
    /**
     * A SYSTEM card (the ERP an integration uses), not an integration. Its
     * `url` is its screen, opened through the extension because the link needs a
     * key the webview never holds.
     */
    isSystem?: boolean;
    /** What kind of system it is ("ERP"), shown as a badge. System cards only. */
    typeBadge?: string;
    /**
     * A system added from its integration's card ("Add another ERP", AB-16): removing it
     * leaves the integration, which only stops sending it orders. System cards only.
     */
    removesAlone?: boolean;
    /**
     * The cards this one is connected to: the systems an integration connects, or the
     * integration a system belongs to. One word both ways — "Connected to" (owner,
     * 2026-10-01) — so it carries no label of its own. Absent when none.
     */
    linked?: { cards: LinkedCard[] };
}

/** A card this one is linked to, as the face and the flyout name it. */
export interface LinkedCard {
    id: string;
    name: string;
    /** What the other card is ("ERP"), when it says; names a count of several on a face. */
    typeBadge?: string;
    statusLabel: string;
    dotVariant: StatusDotVariant;
    status: CardStatus;
}

/** One sub-labelled line of the Commerce scope row. */
export interface CommerceScopePart {
    label: string;
    code: string;
    /**
     * The name the scope was CHOSEN by, when the deployment captured one.
     *
     * Absent on every mesh deployed before names were captured, and on any part
     * the user has not re-picked since. Consumers render the bare code then —
     * that is the correct rendering, not a degraded one.
     */
    name?: string;
}
