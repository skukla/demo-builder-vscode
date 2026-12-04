/**
 * Configuration Loader
 *
 * Simple utility for loading and parsing JSON configuration files.
 * Created to support prerequisite refactoring work.
 */

import * as fs from 'fs';
import { plain, PlainError } from '@/core/utils/plainText';
import { sanitizeErrorForLogging } from '@/core/validation/SensitiveDataRedactor';

/** One of the extension's own bundled files could not be read or parsed. */
const CONFIGURATION_UNREADABLE = plain("Couldn't read Demo Builder's configuration.");

export interface LoadOptions {
    validationErrorMessage?: string;
}

/**
 * Generic configuration file loader
 */
export class ConfigurationLoader<T> {
    constructor(private configPath: string) {}

    async load(options: LoadOptions = {}): Promise<T> {
        try {
            const content = fs.readFileSync(this.configPath, 'utf-8');
            return JSON.parse(content) as T;
        } catch (error) {
            // The caller's stem and the file system's or parser's reason stay the raw message, for
            // the log; the SC reads what did not happen (PL-124).
            const message = options.validationErrorMessage || 'Failed to load configuration';
            const sanitizedError = sanitizeErrorForLogging((error as Error).message);
            throw new PlainError(CONFIGURATION_UNREADABLE, `${message}: ${sanitizedError}`);
        }
    }
}
