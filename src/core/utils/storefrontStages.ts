/**
 * The storefront's stages, in the one stage table (`operationStages.ts`), which spreads
 * them into `OPERATION_STAGES`: callers reach them as `OPERATION_STAGES.<key>` like any
 * other, and the same rules hold (a label that fits beside its operation's title, a
 * verb from the one list, an expectation and a detail). Kept in their own file so the table stays under the util size limit.
 *
 * Where a step IS one of the storefront's jobs (`storefrontJobs.ts`), its label is the
 * job's name, by reference, so the step and the job cannot be worded apart.
 */

import { STOREFRONT_JOBS } from './storefrontJobs';

export const STOREFRONT_STAGES = {
    // config.json, published: ONE job wherever it runs (progress vocabulary slice 3,
    // owner 2026-10-16). The dashboard's and Configure's Republish, the mesh deploy's
    // follow-up (a redeploy that changed the mesh's address left the storefront on the
    // old one until someone republished by hand, 2026-09-21) and Repair Site
    // Configuration each named it differently until then. Measured from five config
    // publishes in the Debug Logs (2026-10-12 and 15): 8 to 9 seconds from the push to
    // the CDN check, under a second when config.json had not changed.
    publishingSettings: {
        label: STOREFRONT_JOBS.publishingSettings,
        expectation: 'Usually about 10 seconds',
        detail: 'Uploading settings',
    },
    // The Configuration Service entry Repair Site Configuration writes again. Measured
    // from one reset (2026-10-16): 13 seconds, an Admin API key made on the way.
    updatingSiteConfig: {
        label: STOREFRONT_JOBS.updatingSiteConfig,
        expectation: 'Usually under a minute',
        detail: 'Updating Configuration Service',
    },
    // Republish's steps between the code and the pages. Measured in two resets of the
    // scratch storefront (2026-10-16), which run the same calls: the permissions in
    // under a second, the cache purge in about half a second.
    settingSitePermissions: {
        label: STOREFRONT_JOBS.settingSitePermissions,
        expectation: 'Usually a few seconds',
        detail: 'Granting DA.live access',
    },
    clearingCache: {
        label: STOREFRONT_JOBS.clearingCache,
        expectation: 'Usually a few seconds',
        detail: 'Purging CDN cache',
    },
    // A republish after the store changed (EDS-44): the config, then the old store's
    // product pages out, the catalog menu swapped, the new store's product pages warmed
    // (`warmingProductPages`, Reset's step for the same job).
    removingProductPages: {
        label: STOREFRONT_JOBS.removingProductPages,
        expectation: 'Usually under a minute',
        detail: 'Finding product pages',
    },
    // Republish refreshes the catalog menu, or swaps it after a store change. Measured
    // from one reset (2026-10-16): 47 seconds for 11 category pages.
    updatingCatalogMenu: {
        label: STOREFRONT_JOBS.updatingCatalogMenu,
        expectation: 'Usually under a minute',
        detail: 'Updating category pages',
    },
    // Configure's Republish with block library work pending (EDS-39): the libraries
    // unticked go first, then the ones ticked, then the DA.live block list follows.
    removingBlockLibraries: {
        label: 'Removing libraries from the site',
        expectation: 'Usually under a minute',
        detail: 'Removing library blocks',
    },
    addingBlockLibraries: {
        label: 'Adding block libraries',
        expectation: 'Usually under a minute',
        detail: 'Copying library blocks',
    },
    publishingBlockList: {
        label: STOREFRONT_JOBS.publishingBlockList,
        expectation: 'Usually under a minute',
        detail: 'Publishing block list pages',
    },

    // Sync Storefront (progress vocabulary slice 2, owner 2026-10-16): save, push,
    // publish the code; the three merge steps only when GitHub has work the SC does
    // not. No sync run was in the Debug Logs to measure: every expectation here is a
    // FIRST ESTIMATE, NOT MEASURED, except the code publish, which is one page's
    // preview and publish (about 4 seconds for the block list's page, 2026-10-16).
    savingChanges: {
        label: 'Saving your changes',
        expectation: 'Usually a few seconds',
        detail: 'Committing changes',
    },
    mergingChanges: {
        label: 'Merging their work in',
        expectation: 'Usually a few seconds',
        detail: 'Merging remote changes',
    },
    waitingForMerge: {
        label: 'Waiting for your merge',
        expectation: 'Until you finish merging',
        detail: 'Resolve conflicts in Source Control',
    },
    finishingMerge: {
        label: 'Finishing the merge',
        expectation: 'Usually a few seconds',
        detail: 'Completing merge',
    },
    pushingToGitHub: {
        label: 'Pushing to GitHub',
        expectation: 'Usually a few seconds',
        detail: 'Pushing commit',
    },
    // Republish's step too, where it publishes the whole code tree: about a second in
    // two resets of the scratch storefront (2026-10-16), which make the same call.
    publishingCode: {
        label: STOREFRONT_JOBS.publishingCode,
        expectation: 'Usually a few seconds',
        detail: 'Publishing code',
    },

    // Refresh Blocks, then the block list above. Measured from six library-only runs
    // in the Debug Logs (2026-10-15 and 16): building took 11 to 36 seconds, the
    // DA.live settings under a second.
    buildingBlockLibrary: {
        label: STOREFRONT_JOBS.buildingBlockLibrary,
        expectation: 'Usually under a minute',
        detail: 'Creating block pages',
    },
    applyingDaLiveSettings: {
        label: STOREFRONT_JOBS.applyingDaLiveSettings,
        expectation: 'Usually a few seconds',
        detail: 'Writing editor settings',
    },

    // The wizard's storefront setup, before the work it shares with Reset (whose steps
    // it shows for that part: 'Publishing code and settings', 'Copying the content',
    // 'Setting up authoring', 'Publishing the pages' and the rest). Measured from five
    // setups in the Debug Logs (2026-10-12, four new repositories, and 2026-10-15, an
    // existing one): 19 to 35 seconds from the start to the content source being
    // connected for a new repository, about a second for an existing one; the code
    // step 21 seconds with two block libraries.
    settingUpRepository: {
        label: 'Setting up the repository',
        expectation: 'Usually under a minute',
        detail: 'Creating from template',
    },
    settingUpCode: {
        label: 'Setting up the code',
        expectation: 'Usually under a minute',
        detail: 'Configuring content source',
    },

    // Deleting a project: the storefront taken down (`storefrontTeardown.ts`), its
    // repository, then the project's own files. Measured from two deletes in the
    // Debug Logs (2026-10-09, 119 pages: about 50 seconds unpublishing, 21 for 49
    // product pages, 15 for 68 DA.live files, under a second each for the settings and
    // the repository, 3 for the files; 2026-10-14 agrees).
    takingPagesOffSite: {
        label: 'Unpublishing pages',
        expectation: 'Usually about a minute',
        detail: 'Removing pages from the CDN',
    },
    clearingDaLiveContent: {
        label: STOREFRONT_JOBS.clearingContent,
        expectation: 'Usually under a minute',
        detail: 'Deleting DA.live documents',
    },
    clearingSiteSettings: {
        label: 'Deleting DA.live settings',
        expectation: 'Usually a few seconds',
        detail: 'Deleting permissions and configuration',
    },
    deletingRepository: {
        label: 'Deleting the repository',
        expectation: 'Usually a few seconds',
        detail: 'Deleting GitHub repository',
    },
    // AEM's own copy of the code, one file at a time once the repository is gone
    // (EDS-67, `storefrontCodeRemoval.ts`). Measured 2026-11-18 from the Debug Logs: about
    // 3.5 files a second, and a B2B storefront has about 770 files AEM serves (3,482 in the
    // repository; `.hlxignore` leaves out the rest, which are skipped), so about 4 minutes.
    // The line under it counts the files.
    removingSiteCode: {
        label: "Deleting the site's code",
        expectation: 'Usually a few minutes',
        detail: 'Removing code from the CDN',
    },
    // The site's AEM Configuration Service record, once the repository is gone (EDS-73,
    // `siteRegistrationRemoval.ts`): one DELETE and one re-read. Not yet measured live; two
    // calls of the kind the other settings steps make in under a second each.
    removingSiteRegistration: {
        label: 'Deleting the site configuration',
        expectation: 'Usually a few seconds',
        detail: 'Removing the AEM site configuration',
    },
    removingProjectFiles: {
        label: 'Deleting project files',
        expectation: 'Usually a few seconds',
        detail: 'Deleting project folder',
    },
    // Site Access's "check access": a poll of about two minutes (`waitForConfigAccess`
    // sleeps 30s, 30s, 45s). The checks it has made are a count, on the line under it.
    waitingForSiteAccess: {
        label: 'Waiting for site access',
        expectation: 'Up to about two minutes',
        detail: 'Verifying admin role',
    },
} as const satisfies Record<string, { label: string; expectation: string; detail: string }>;
