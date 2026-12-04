/**
 * How a project's destination (an Adobe project and workspace) is named to the SC. The
 * Integrations screen's change of destination and an Edit that moves the project both name it
 * here, so the two cannot drift apart, and neither ever shows an id or "undefined" (PL-124).
 *
 * @module features/dashboard/services/destinationLabel
 */

import { plain, plainLine, plainName, type PlainText } from '@/core/utils/plainText';
import type { DestinationRef } from '@/types/webviewRequests';

/** What a destination project with no name is called. */
const UNNAMED_PROJECT = plain('the new Adobe project');

/** A destination side's name: its title, else its name. */
function nameOfRef(ref: DestinationRef): PlainText | undefined {
    const name = ref.title ?? ref.name;
    return name ? plainName(name) : undefined;
}

/**
 * The destination project's name, or words for it when it has none: never its id.
 *
 * @param project - the Adobe project moved to
 */
export function destinationProjectName(project: DestinationRef): PlainText {
    return nameOfRef(project) ?? UNNAMED_PROJECT;
}

/**
 * The destination as the SC reads it, "Project, Workspace": the progress title, the progress
 * lines and the move's own sentences. A workspace with no name is left out.
 *
 * @param project - the Adobe project moved to
 * @param workspace - its workspace
 */
export function destinationLabel(project: DestinationRef, workspace: DestinationRef): PlainText {
    const workspaceName = nameOfRef(workspace);
    const projectName = destinationProjectName(project);
    return workspaceName ? plainLine`${projectName}, ${workspaceName}` : projectName;
}
