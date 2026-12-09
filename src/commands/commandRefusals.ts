/**
 * Refusals more than one palette command answers in the same words (PL-124).
 *
 * @module commands/commandRefusals
 */

import { plain } from '@/core/utils/plainText';

/** A command that acts on the open project, run with none open. */
export const NO_PROJECT_LOADED = plain('No project loaded.');
