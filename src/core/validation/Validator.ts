/**
 * Validator
 *
 * Composable validation functions for input validation.
 * Provides a functional approach to building complex validators.
 */

import { plain, plainLine, type PlainText } from '@/core/utils/plainText';

/** The URL validator's own refusal, for a value that is not an http(s) URL. */
const INVALID_URL = plain('Invalid URL format. Must start with http:// or https://');

/**
 * Result of a validation check
 */
export interface ValidationResult {
    valid: boolean;
    error?: PlainText;
}

/**
 * Validator function type
 */
export type Validator = (value: string) => ValidationResult;

/**
 * Create a valid result
 */
const valid = (): ValidationResult => ({ valid: true });

/**
 * Create an invalid result with error message
 */
const invalid = (error: PlainText): ValidationResult => ({ valid: false, error });

/**
 * Validates that a value is not empty
 * @param message - Custom error message (optional)
 */
export const required = (message?: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (value === null || value === undefined || value.trim() === '') {
            return invalid(message || plain('This field is required'));
        }
        return valid();
    };
};

/**
 * Creates a validator for minimum string length
 * @param min - Minimum length required
 * @param message - Custom error message (optional)
 */
export const minLength = (min: number, message?: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (!value || value.length < min) {
            return invalid(message || plainLine`Must be at least ${min} characters`);
        }
        return valid();
    };
};

/**
 * Creates a validator for maximum string length
 * @param max - Maximum length allowed
 * @param message - Custom error message (optional)
 */
export const maxLength = (max: number, message?: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (value && value.length > max) {
            return invalid(message || plainLine`Must be at most ${max} characters`);
        }
        return valid();
    };
};

/**
 * Creates a validator for regex pattern matching
 */
export const pattern = (regex: RegExp, errorMessage: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (!regex.test(value)) {
            return invalid(errorMessage);
        }
        return valid();
    };
};

/**
 * Compose multiple validators into a single validator.
 * Validators are run in order; first failure is returned.
 */
export const compose = (...validators: Validator[]): Validator => {
    return (value: string): ValidationResult => {
        for (const validator of validators) {
            const result = validator(value);
            if (!result.valid) {
                return result;
            }
        }
        return valid();
    };
};

/**
 * Validates URL format (http:// or https://)
 *
 * @param message - Custom error message (optional)
 * @returns Validator function
 *
 * @example
 * ```typescript
 * const urlValidator = url();
 * urlValidator('https://example.com'); // { valid: true }
 * urlValidator('not-a-url'); // { valid: false, error: 'Invalid URL format...' }
 * ```
 */
export const url = (message?: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (!value || value.trim() === '') return valid();

        // Check protocol first
        if (!value.startsWith('http://') && !value.startsWith('https://')) {
            return invalid(message || INVALID_URL);
        }

        // Validate URL format using native URL constructor
        try {
            new URL(value);
            return valid();
        } catch {
            return invalid(message || INVALID_URL);
        }
    };
};

/**
 * Validates alphanumeric characters (letters, numbers, hyphens, underscores)
 *
 * @param message - Custom error message (optional)
 * @param allowSpaces - Whether to allow spaces (default: false)
 * @returns Validator function
 *
 * @example
 * ```typescript
 * const alphanumValidator = alphanumeric();
 * alphanumValidator('project-name_123'); // { valid: true }
 * alphanumValidator('project@name'); // { valid: false, error: '...' }
 *
 * const withSpaces = alphanumeric(undefined, true);
 * withSpaces('project name 123'); // { valid: true }
 * ```
 */
export const alphanumeric = (message?: PlainText, allowSpaces: boolean = false): Validator => {
    return (value: string): ValidationResult => {
        if (!value || value.trim() === '') return valid();
        const regex = allowSpaces ? /^[a-zA-Z0-9-_ ]+$/ : /^[a-zA-Z0-9-_]+$/;
        if (!regex.test(value)) {
            return invalid(message || plain('Only letters, numbers, hyphens, and underscores allowed'));
        }
        return valid();
    };
};

/**
 * Validates that string is lowercase
 *
 * @param message - Custom error message (optional)
 * @returns Validator function
 *
 * @example
 * ```typescript
 * const lowercaseValidator = lowercase();
 * lowercaseValidator('project-name'); // { valid: true }
 * lowercaseValidator('ProjectName'); // { valid: false, error: 'Must be lowercase' }
 * ```
 */
export const lowercase = (message?: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (!value || value.trim() === '') return valid();
        if (value !== value.toLowerCase()) {
            return invalid(message || plain('Must be lowercase'));
        }
        return valid();
    };
};

/**
 * Makes another validator optional (skip if empty)
 *
 * Wraps a validator to skip validation if the value is empty.
 * Useful for optional fields that should be validated only when provided.
 *
 * @param validator - Validator to apply if value is not empty
 * @returns Validator function that skips validation for empty values
 *
 * @example
 * ```typescript
 * const optionalEmailValidator = optional(email());
 * optionalEmailValidator(''); // { valid: true } - empty is ok
 * optionalEmailValidator('user@example.com'); // { valid: true }
 * optionalEmailValidator('not-email'); // { valid: false, error: 'Invalid email' }
 *
 * const optionalUrlValidator = optional(url());
 * optionalUrlValidator(''); // { valid: true } - empty is ok
 * optionalUrlValidator('https://example.com'); // { valid: true }
 * ```
 */
export const optional = (validator: Validator): Validator => {
    return (value: string): ValidationResult => {
        if (!value || value.trim() === '') return valid();
        return validator(value);
    };
};

/**
 * Validates email format
 *
 * @param message - Custom error message (optional)
 * @returns Validator function
 *
 * @example
 * ```typescript
 * const emailValidator = email();
 * emailValidator('user@example.com'); // { valid: true }
 * emailValidator('not-an-email'); // { valid: false, error: 'Invalid email format' }
 * ```
 */
export const email = (message?: PlainText): Validator => {
    return (value: string): ValidationResult => {
        if (!value || value.trim() === '') return valid();
        // Simple email regex - matches most common email formats
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(value)) {
            return invalid(message || plain('Invalid email format'));
        }
        return valid();
    };
};

/**
 * Normalize a URL by removing trailing slashes
 *
 * Users often paste URLs with trailing slashes (e.g., from browser address bar).
 * This function strips trailing slashes to ensure consistent URL handling.
 *
 * @param value - URL string to normalize
 * @returns Normalized URL without trailing slashes
 *
 * @example
 * ```typescript
 * normalizeUrl('https://example.com/'); // 'https://example.com'
 * normalizeUrl('https://example.com/path/'); // 'https://example.com/path'
 * normalizeUrl('https://example.com'); // 'https://example.com' (unchanged)
 * normalizeUrl(''); // '' (unchanged)
 * ```
 */
export const normalizeUrl = (value: string): string => {
    if (!value) return value;
    // Remove trailing slashes but preserve the rest of the URL
    return value.replace(/\/+$/, '');
};

/**
 * Check if a string looks like a URL (starts with http:// or https://)
 */
export const isUrlValue = (value: string): boolean => {
    if (!value || typeof value !== 'string') return false;
    return value.startsWith('http://') || value.startsWith('https://');
};

/**
 * Normalize a value if it's a URL, otherwise return unchanged
 *
 * Useful for normalizing config values without needing field type metadata.
 *
 * @param value - Any string value
 * @returns Normalized URL if value is URL-like, otherwise original value
 */
export const normalizeIfUrl = (value: string): string => {
    if (isUrlValue(value)) {
        return normalizeUrl(value);
    }
    return value;
};
