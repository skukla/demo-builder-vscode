/**
 * The CSP nonce on scripts Demo Builder writes into a storefront's head.html (EDS-122).
 *
 * aem-boilerplate-commerce's security policy is `'strict-dynamic'`: a script without the page's
 * nonce never runs. So no package has to remember it, every script line Demo Builder vendors gets the
 * nonce that head.html's own scripts carry, as the smart-404 block does (`extractCspNonce`).
 *
 * @module features/eds/services/headScriptNonce
 */

import { extractCspNonce } from './pdp/pdp404Snippet';

/** The nonce the boilerplate's head.html gives its scripts, which the CDN swaps for the page's. */
const BOILERPLATE_NONCE = 'aem';

/** `html` with head.html's nonce on every `<script>` tag that has none. */
export function withScriptNonces(html: string, head: string): string {
    const nonce = extractCspNonce(head) ?? BOILERPLATE_NONCE;
    return html.replace(/<script(?![^>]*\snonce=)\s/gi, `<script nonce="${nonce}" `);
}

/**
 * `block` with each line that is one of `lines` less its nonce given the nonce back. A line exactly as
 * Demo Builder once wrote it is Demo Builder's, so this never changes a line the SC edited.
 */
export function withNoncedLines(block: string, lines: readonly string[]): string {
    const nonced = new Map(
        lines
            .map((line) => [line.replace(/\snonce="[^"]*"/i, ''), line] as const)
            .filter(([bare, line]) => bare !== line),
    );
    return block
        .split('\n')
        .map((line) => nonced.get(line.trim()) ?? line)
        .join('\n');
}
