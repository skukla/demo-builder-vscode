/**
 * The name of a project that is being created, for the tools that stop or continue it (AI-86).
 *
 * A running creation is held by its folder name, and has no project file to look a title up in yet.
 * The folder name is made from the title, and making it again from a folder name changes nothing,
 * so either finds the creation.
 *
 * @module features/ai/server/creatingName
 */

import { projectNaming } from '@/core/validation/projectNaming';

/** How both tools describe the input. */
export const CREATING_NAME = 'The project being created: its title as given, or its folder name';

/**
 * @param typed - the tool's `projectName` argument
 * @returns the folder name the creation is held by; empty when there is none
 */
export function creatingName(typed: unknown): string {
    const asked = String(typed ?? '').trim();
    const naming = projectNaming(asked);
    return 'said' in naming ? asked : naming.name;
}
