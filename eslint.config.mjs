import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import importPlugin from 'eslint-plugin-import';
import prettierConfig from 'eslint-config-prettier';
import jest from 'eslint-plugin-jest';

export default tseslint.config(
    eslint.configs.recommended,
    ...tseslint.configs.recommended, // Basic TS rules, not type-checked
    prettierConfig,
    {
        files: ['src/**/*.ts', 'src/**/*.tsx'],
        languageOptions: {
            parserOptions: {
                ecmaVersion: 2022,
                sourceType: 'module',
                ecmaFeatures: {
                    jsx: true,
                },
            },
        },
        settings: {
            react: {
                version: 'detect',
            },
        },
        plugins: {
            react,
            'react-hooks': reactHooks,
            'jsx-a11y': jsxA11y,
            'import': importPlugin,
        },
        rules: {
            // TypeScript rules (basic, not type-checked)
            '@typescript-eslint/no-explicit-any': 'warn', // Warn only - Phase 05 already handled this
            '@typescript-eslint/no-unused-vars': ['error', {
                argsIgnorePattern: '^_',
                varsIgnorePattern: '^_',
                caughtErrorsIgnorePattern: '^_',
            }],
            '@typescript-eslint/no-non-null-assertion': 'warn',

            // Core quality rules (genuinely prevent bugs)
            'no-console': ['warn', { allow: ['warn', 'error'] }],
            'no-debugger': 'error',
            'no-alert': 'error',
            'no-var': 'error',
            'prefer-const': 'error',
            'no-duplicate-imports': 'error',
            'eqeqeq': ['error', 'always', { null: 'ignore' }], // === instead of ==
            'no-eval': 'error',
            'no-implied-eval': 'error',
            'no-return-await': 'warn',

            // Reasonable complexity limits (not draconian)
            'complexity': ['warn', 25], // Raised from 15
            'max-depth': ['warn', 5], // Raised from 4
            'max-nested-callbacks': ['warn', 4], // Raised from 3

            // Style consistency (Prettier handles most, these are logic-based)
            'comma-dangle': ['error', 'always-multiline'],
            'object-curly-spacing': ['error', 'always'],
            'array-bracket-spacing': ['error', 'never'],

            // React rules (for .tsx files)
            'react/jsx-uses-react': 'off', // Not needed in React 17+
            'react/react-in-jsx-scope': 'off', // Not needed in React 17+
            'react/prop-types': 'off', // Using TypeScript
            'react/jsx-no-target-blank': 'error',
            'react/jsx-key': 'error',
            'react/no-children-prop': 'error',
            'react/no-danger': 'warn',
            'react/no-deprecated': 'error',
            'react/self-closing-comp': 'warn',

            // React Hooks rules
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'warn',

            // Accessibility rules
            'jsx-a11y/alt-text': 'error',
            'jsx-a11y/aria-props': 'error',
            'jsx-a11y/aria-role': 'error',
            'jsx-a11y/role-supports-aria-props': 'error',
            'jsx-a11y/click-events-have-key-events': 'warn',
            'jsx-a11y/no-static-element-interactions': 'warn',

            // Import ordering
            'import/order': ['warn', {
                'groups': [
                    'builtin',
                    'external',
                    'internal',
                    'parent',
                    'sibling',
                    'index',
                ],
                'newlines-between': 'never',
                'alphabetize': { order: 'asc', caseInsensitive: true },
            }],
            'import/no-duplicates': 'error',
            'import/newline-after-import': 'warn',

            // Path alias enforcement (hybrid pattern)
            // Block cross-boundary relative imports, allow within-directory imports
            'no-restricted-imports': ['error', {
                'patterns': [
                    {
                        'group': [
                            '../core/*',
                            '../features/*',
                            '../commands/*',
                            '../types/*',
                            '../utils/*',
                            '../webviews/*',
                            '../../core/*',
                            '../../features/*',
                            '../../commands/*',
                            '../../types/*',
                            '../../utils/*',
                            '../../webviews/*',
                            '../../../core/*',
                            '../../../features/*',
                            '../../../commands/*',
                            '../../../types/*',
                        ],
                        'message': 'Use path aliases (@/core/*, @/features/*, etc.) for cross-boundary imports. Within-directory imports (./) are allowed.',
                    },
                ],
            }],
        },
    },
    // Plain words for people (PL-102): only the plainText module makes a PlainText, and only the
    // translator modules use its translator-only entry. A cast would let raw text through the type.
    {
        files: ['src/**/*.ts', 'src/**/*.tsx'],
        ignores: [
            'src/core/utils/plainText.ts',
            'src/features/data-installer/plainFailure.ts',
            // The GitHub translator (PL-124 slice 2b): its table's words are plain by construction.
            'src/features/eds/services/errorFormatters.ts',
        ],
        rules: {
            'no-restricted-syntax': ['error',
                {
                    selector: "TSAsExpression[typeAnnotation.typeName.name='PlainText'], TSTypeAssertion[typeAnnotation.typeName.name='PlainText']",
                    message: 'Do not cast to PlainText: use plain(), plainLine(), plainName() or plainFailure() from @/core/utils/plainText.',
                },
                {
                    selector: "ImportDeclaration[source.value='@/core/utils/plainText'] > ImportSpecifier[imported.name='translated']",
                    message: 'translated() is for translator modules only; use plainFailure() or plain().',
                },
            ],
        },
    },
    {
        files: ['webview-ui/**/*.ts', 'webview-ui/**/*.tsx'],
        plugins: {
            react,
            'react-hooks': reactHooks,
            'import': importPlugin,
        },
        rules: {
            // Path alias enforcement for webview-ui (hybrid pattern)
            'no-restricted-imports': ['error', {
                'patterns': [
                    {
                        'group': [
                            '../shared/*',
                            '../configure/*',
                            '../dashboard/*',
                            '../welcome/*',
                            '../wizard/*',
                            '../../shared/*',
                            '../../configure/*',
                            '../../dashboard/*',
                            '../../welcome/*',
                            '../../wizard/*',
                            '../../../shared/*',
                        ],
                        'message': 'Use path aliases (@/shared/*, @/configure/*, etc.) for cross-boundary imports in webview-ui. Within-directory imports (./) are allowed.',
                    },
                ],
            }],
        },
    },
    {
        files: ['tests/**/*.ts', 'tests/**/*.tsx'],
        plugins: { jest },
        rules: {
            // ── Jest best practices (ADR-016) ────────────────────────────
            // The community rule set, adopted 2026-08-28 because it catches
            // with AST accuracy what the craft census could only approximate
            // by regex. WARN tier during the burn-down (PL-14 ratchets these
            // to error as each class reaches zero); the three below are ERROR
            // from day one — each is a test that silently proves nothing.
            'jest/no-focused-tests': 'error',      // .only disables its whole file
            'jest/no-identical-title': 'error',    // a shadowed test never runs alone
            'jest/valid-expect': 'error',          // a malformed expect asserts nothing
            // Assertion-free tests. `assertFunctionNames` must list this repo's own
            // assertion helpers or the rule reports every test that uses one — 65 of
            // the 107 it flagged on 2026-09-10 were helper calls, not missing
            // assertions, and the noise is what let the real ones sit unread. Each
            // name below was checked to FAIL its test on violation — by `expect` or, for
            // `expectWithinCeiling`, by throwing, which fails a test just as well. Add a
            // new helper here
            // when you write one; a warning naming it is the prompt to confirm it
            // actually asserts.
            'jest/expect-expect': ['warn', {
                assertFunctionNames: [
                    'expect',
                    'expectCeiling',
                    'expectWithinCeiling',
                    'expectFloor',
                    'expectClean',
                    'expectBanned',
                    'expectEnvelope',
                    'expectEnabled',
                    'expectDisabled',
                    'expectStartDisabled',
                    'expectExportDisabled',
                ],
            }],
            'jest/no-disabled-tests': 'warn',
            'jest/no-conditional-expect': 'warn',  // assertions that can be skipped
            'jest/no-standalone-expect': 'warn',
            'jest/valid-title': 'warn',
            'jest/no-alias-methods': 'warn',
            'jest/prefer-to-be': 'warn',
            'jest/prefer-to-have-length': 'warn',

            // No test erases a type (PL-32, PL-112). `as any` and `as never` reached zero
            // in tests/ under a shrink-only ceiling; this ban replaced the ceiling when it
            // emptied, as the feature-barrel ledger did. A builder is typed as the REAL
            // type it fakes (handbook, "No test erases a type").
            'no-restricted-syntax': ['error',
                {
                    // The bare keyword and its arrays (`as any[]`, `as any[][]`): the forms the
                    // ceiling's `\bas\s+any\b` counted. `as Record<string, any>` it never did.
                    selector: [
                        'TSAsExpression > TSAnyKeyword.typeAnnotation',
                        'TSTypeAssertion > TSAnyKeyword.typeAnnotation',
                        'TSAsExpression > TSArrayType.typeAnnotation > TSAnyKeyword',
                        'TSAsExpression > TSArrayType.typeAnnotation > TSArrayType > TSAnyKeyword',
                        'TSTypeAssertion > TSArrayType.typeAnnotation > TSAnyKeyword',
                    ].join(', '),
                    message: 'Do not erase a type in a test: no `as any`. Type the value as what it fakes (a builder in tests/helpers/, jest.Mocked<T>).',
                },
                {
                    selector: [
                        'TSAsExpression > TSNeverKeyword.typeAnnotation',
                        'TSTypeAssertion > TSNeverKeyword.typeAnnotation',
                        'TSAsExpression > TSArrayType.typeAnnotation > TSNeverKeyword',
                        'TSAsExpression > TSArrayType.typeAnnotation > TSArrayType > TSNeverKeyword',
                        'TSTypeAssertion > TSArrayType.typeAnnotation > TSNeverKeyword',
                    ].join(', '),
                    message: 'Do not erase a type in a test: no `as never`. Type the value as what it fakes (a builder in tests/helpers/, jest.Mocked<T>).',
                },
            ],

            // Relax rules for tests
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-require-imports': 'off',
            '@typescript-eslint/no-unused-vars': ['error', {
                argsIgnorePattern: '^_',
                varsIgnorePattern: '^_',
                caughtErrorsIgnorePattern: '^_',
            }],
            'no-console': 'off',
            'max-nested-callbacks': 'off',

            // NO `max-lines` HERE. Test file size is owned by
            // `scripts/check-test-file-sizes.js` — one instrument, two tiers
            // (warn >500, ERROR >750 which blocks CI), an exclusions file, and it
            // runs both as its own CI workflow and as step 5 of `npm run gate`.
            //
            // A `max-lines: ['warn', {max: 500, skipBlankLines, skipComments}]`
            // sat here until 2026-09-10 and was a SECOND opinion on the same
            // policy that disagreed with the first: eslint counts code lines and
            // the validator counts raw lines, so eslint named 12 files while the
            // validator named 144. Twelve is not a worklist — it is an arbitrary
            // slice of a population the repo knowingly tolerates, and six of the
            // twelve were between 501 and 528 lines.
            //
            // Two reasons it had to go rather than be reconciled. Silent
            // divergence between two copies of one rule is the thing this repo
            // bans everywhere else; and a permanent 12-warning floor made the
            // gate's stated bar — zero errors AND zero warnings — unreachable,
            // which is how a warning stream stops being read at all.
            //
            // Nothing was lost: the same >500 advisory still prints for all 144
            // files on every gate run, and >750 still fails CI.
        },
    },
    {
        ignores: [
            'dist/**',
            'node_modules/**',
            'scripts/**',
            'out/**',
            '*.config.mjs',
            '*.config.js',
            'coverage/**',
            'webpack.config.js',
            'jest.config.js',
            'esbuild.config.js',
            'tests/__mocks__/**/*.js',
            // Verbatim upstream sources pinned for anchor-match tests. Linting
            // them reports on someone else's code, in the wrong environment
            // (browser globals under a Node config), and any fix would be
            // overwritten by the documented `curl` re-pin in the fixture README.
            'tests/fixtures/**',
        ],
    }
);
