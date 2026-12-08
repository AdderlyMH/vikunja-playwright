// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import playwright from 'eslint-plugin-playwright';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'node_modules/',
      'test-results/',
      'playwright-report/',
      'blob-report/',
      'openapi/',
      'src/api/generated/',
      '.idea/',
    ],
  },

  // Plain Node helpers (hooks, git hooks, CI scripts): untyped lint.
  {
    files: ['**/*.mjs', '**/*.cjs', '**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  // TypeScript: strict, type-aware.
  {
    files: ['**/*.ts'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: 'Import `env` from src/config/env.ts instead.',
        },
      ],
    },
  },
  {
    files: ['src/config/env.ts'],
    rules: { 'no-restricted-properties': 'off' },
  },

  // k6 scripts (perf/k6/, own tsconfig with @types/k6, no Node). @types/k6 declares scenario
  // options as classes (BaseScenario), but k6 only takes plain object literals, the documented
  // usage; this rule would reject every scenario.
  {
    files: ['perf/k6/**/*.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },

  // Playwright rules for tests.
  {
    files: ['tests/**/*.ts'],
    ...playwright.configs['flat/recommended'],
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      // Helpers that wrap `expect` (src/perf, src/a11y) count as assertions.
      'playwright/expect-expect': [
        'warn',
        { assertFunctionNames: ['expectWithinBudget', 'expectViolations'] },
      ],
    },
  },

  prettier,
);
