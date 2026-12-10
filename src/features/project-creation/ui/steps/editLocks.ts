/**
 * What Edit leaves to Configure.
 *
 * Edit changes what a project is built from: package, stack, backend, Adobe
 * project, repository and site, integrations, datapack. Configure changes the
 * settings of the project as it stands. These used to be changeable in both,
 * each behaving differently depending on the screen; in Edit they are now not
 * changeable:
 *
 *  - the Commerce connection, store codes and catalog settings, whose three steps
 *    are left out of Edit's strip altogether (Backend says why, once, linking to
 *    Configure) while the summary still shows their values (owner, 2026-10-17);
 *  - the block libraries (Configure removes an unticked one; Edit did not). Their
 *    step is left out too, with no line in its place: the summary shows them
 *    (owner, 2026-10-17).
 *
 * The project name was a third, locked because Edit changed the label and not the
 * folder. Edit now renames with the same rename Configure uses, after the Edit
 * (`editRenameTo`, `renameAfterEdit`), so it is changeable in both again.
 *
 * The Commerce settings and block libraries come back when the package or the
 * backend changes, because that change resets them and the new foundation needs
 * them chosen again (`foundationChanged`).
 *
 * @module features/project-creation/ui/steps/editLocks
 */

import type { WizardState } from '@/types/webview';

/**
 * Edit's quiet line under the backend cards, where the Commerce settings steps are
 * left out: the sentence, then its link (SetInConfigureNote; owner, 2026-10-17).
 */
export const COMMERCE_SET_IN_CONFIGURE = 'Connection, store and catalog settings are changed in';
export const PROJECT_CONFIGURATION_LINK = 'project configuration';

/**
 * The line under the project name: the folder it makes, or in Edit moves to. Edit
 * renames with the same rename Configure uses, after the Edit (owner, 2026-10-17).
 *
 * When the typed name starts with a number, the folder leaves it out (names start with a
 * letter, `normalizeIdentifierName`), and the line says so (PL-100).
 *
 * @param state - wizard state
 * @returns the description, or undefined before a name is typed
 */
export function projectNameDescription(
    state: Pick<WizardState, 'projectName' | 'projectTitle'>,
): string | undefined {
    if (!state.projectName) return undefined;
    const folder = `Folder: ${state.projectName}`;
    const leftOut = leftOutSentence(state.projectTitle);
    return leftOut ? `${folder}. ${leftOut}` : folder;
}

/**
 * The project name field's error. A name of only numbers leaves no folder name at all,
 * and says why rather than "Project name is required" (PL-100).
 *
 * @param state - wizard state
 * @param validate - the folder-name check for a non-empty slug
 * @returns the error, or undefined when the name is fine or untouched
 */
export function projectNameError(
    state: Pick<WizardState, 'projectName' | 'projectTitle'>,
    validate: (name: string) => string | undefined,
): string | undefined {
    if (state.projectName === undefined) return undefined;
    if (state.projectName === '') return leftOutSentence(state.projectTitle) ?? validate('');
    return validate(state.projectName);
}

/** The sentence naming the leading number the folder drops, when there is one. */
function leftOutSentence(title: string | undefined): string | undefined {
    const lead = /^[^A-Za-z]*/.exec(title ?? '')?.[0] ?? '';
    // From its first digit to its last, as typed: "1028-2 Scratch" left out "1028-2".
    const leftOut = /\d(?:.*\d)?/.exec(lead)?.[0];
    return leftOut ? `Names start with a letter, so ${leftOut} was left out.` : undefined;
}

/**
 * Whether the Commerce settings and block libraries are shown and not changeable.
 *
 * @param state - wizard state
 * @returns true in Edit until the package or backend changes
 */
export function isSetInConfigure(
    state: Pick<WizardState, 'wizardMode' | 'foundationChanged'>,
): boolean {
    return state.wizardMode === 'edit' && state.foundationChanged !== true;
}
