/**
 * Shared types for the app-builder feature
 *
 * Mirrors the mesh module's result shape (DataResult<T>) for consistency.
 */

import { plain } from '@/core/utils/plainText';
import { DataResult } from '@/types/results';

/** An app deploy that failed for a reason nobody named. */
export const APP_NOT_DEPLOYED = plain("The app didn't deploy.");

/**
 * Result of an App Builder app deployment operation.
 *
 * - On success: data contains { appId?, url, deployedUrls? }
 * - On failure: `error` is the sentence a person reads, `agentDetail` the run's own words
 *
 * @example Success
 * { success: true, data: { url: 'https://...', deployedUrls: { 'web/app': 'https://...' } } }
 *
 * @example Failure
 * { success: false, error: APP_NOT_DEPLOYED, agentDetail: 'App deployment failed: ...' }
 */
export type AppDeploymentResult = DataResult<{
    appId?: string;
    url: string;
    deployedUrls?: Record<string, string>;
}>;
