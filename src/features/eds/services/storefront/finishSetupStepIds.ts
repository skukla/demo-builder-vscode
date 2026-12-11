/**
 * The ids of the Finish Setup steps a storefront-building run leaves (PL-101), on
 * `Project.finishSetup` and on the steps the guide lists. In a file of their own, importing
 * nothing, so the dashboard webview (whose Apply runs each step's fix by id) reads the same
 * constants as the extension host.
 *
 * @module features/eds/services/storefront/finishSetupStepIds
 */

/** Republish the Code: code the live site did not serve, or settings it did not publish. */
export const REPUBLISH_CODE_STEP = 'republish-code';

/** Repair the Site Configuration: the site config was not written. */
export const SITE_CONFIG_STEP = 'site-config';
