import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**', 'vendor/**', 'android/**', 'www/**', 'artifacts/**',
      'deploy/cloudflare/public/**', 'assets/**', 'coverage/**', 'test-results/**',
      'playwright-report/**', 'offline-assets.json',
    ],
  },
  {
    files: ['src/**/*.js', 'tools/**/*.mjs', 'tests/**/*.mjs', 'tests/**/*.js', 'server/**/*.js', 'server.mjs', 'sw.js', 'deploy/cloudflare/src/**/*.js', 'scripts/**/*.js', 'playwright.config.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
        WebSocketPair: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-duplicate-case': 'error',
      'no-const-assign': 'error',
      'no-redeclare': 'error',
      'no-func-assign': 'error',
      'no-import-assign': 'error',
      'no-unsafe-negation': 'error',
      'no-unsafe-finally': 'error',
      'valid-typeof': 'error',
      'use-isnan': 'error',
      'no-self-assign': 'error',
    },
  },
];
