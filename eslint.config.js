const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['**/dist/**', 'coverage/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
  {
    files: ['frontend/**/*.{js,jsx,mjs}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    languageOptions: { globals: globals.node },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }] },
  },
  { files: ['**/*.js'], ignores: ['frontend/**'], languageOptions: { sourceType: 'commonjs' } },
  { files: ['tests/**/*.js'], languageOptions: { globals: globals.jest } },
];
