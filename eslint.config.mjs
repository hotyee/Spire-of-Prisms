import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'playwright-report/**', 'test-results/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.es2022,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // Browser globals ONLY outside src/core/ and src/data/
    files: ['src/**/*.ts'],
    ignores: ['src/core/**/*.ts', 'src/data/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
  },
  {
    // Track B Law 1 & Law 2: Strict Headless & Determinism guardrails on src/core/ and src/data/
    files: ['src/core/**/*.ts', 'src/data/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.es2022,
      },
    },
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/core and src/data must stay headless (no DOM/window).' },
        { name: 'document', message: 'src/core and src/data must stay headless (no DOM/document).' },
        { name: 'localStorage', message: 'Use PlatformAdapter outside src/core.' },
        { name: 'sessionStorage', message: 'Use PlatformAdapter outside src/core.' },
        { name: 'navigator', message: 'src/core must not touch browser navigator.' },
        { name: 'performance', message: 'src/core must use fixedDt, never wall-clock performance.' },
        { name: 'requestAnimationFrame', message: 'src/core must stay headless.' },
        { name: 'setTimeout', message: 'src/core must use deterministic fixed-step simulation.' },
        { name: 'setInterval', message: 'src/core must use deterministic fixed-step simulation.' },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Determinism violation: use SeededRNG in GameState, never Math.random().',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'Determinism violation: never use wall-clock Date.now() in core.',
        },
        {
          object: 'performance',
          property: 'now',
          message: 'Determinism violation: never use performance.now() in core.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'Determinism violation: never construct wall-clock new Date() inside core/data.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/render*', '**/ui*', '**/audio*', '**/platform*', '**/main*'],
              message: 'Layer violation: src/core and src/data may not import presentation/platform modules.',
            },
            {
              group: ['pixi.js', 'electron', 'steamworks.js'],
              message: 'Layer violation: rendering/platform libraries are forbidden inside core/data.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['tests/**/*.ts', 'tests/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.es2022,
      },
    },
  },
);
