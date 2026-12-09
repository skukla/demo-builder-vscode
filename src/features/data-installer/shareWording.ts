/**
 * The words sharing a library pack is asked with (owner, 2026-10-30; 2026-11-05 dropped
 * "library" and said where a colleague sees it, under Community), in one place for both
 * runtimes: the flyout's Share dialog, the export question's detail, and the handler's refusal
 * without confirm. Never "Public", "Unshare" or "Make shared".
 *
 * @module features/data-installer/shareWording
 */

import { plain } from '@/core/utils/plainText';

/** What sharing does, said before it is done. */
export const SHARE_CONSENT = plain('Everyone can find and install it under Community Datapacks.');
