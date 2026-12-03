/**
 * The folder name and the title a typed project name gives, or why it can't be one.
 *
 * What an SC types is a TITLE. The folder name is made from it, so "Bodea B2B Demo" lives in
 * `bodea-b2b-demo`. A rename did this already; an agent's creation checked the typed name as if it
 * were the folder's and refused the spaces the wizard takes (AI-86). Both come through here.
 *
 * @module core/validation/projectNaming
 */

import { normalizeProjectName } from './normalizers';
import { validateProjectNameSecurity } from './validators/ProjectNameValidator';
import { plain, plainLine, plainName, plainOf, type PlainText } from '@/core/utils/plainText';

/** A project's two names, or the refusal in our words. */
export type ProjectNaming = { name: string; title: string } | { said: PlainText };

/**
 * @param typed - the project's name as the SC or an agent typed it
 * @returns its folder name and its title, or why it can't be used
 */
export function projectNaming(typed: string): ProjectNaming {
    const title = typed.trim();
    if (!title) return { said: plain('Project name cannot be empty') };
    const name = normalizeProjectName(title);
    if (!name) {
        return {
            said: plainLine`"${plainName(title)}" has no letters to build a folder name from`,
        };
    }
    try {
        validateProjectNameSecurity(name);
    } catch (error) {
        return { said: plainOf(error) ?? plain('Invalid project name') };
    }
    return { name, title };
}
