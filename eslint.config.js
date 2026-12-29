// Lint rules for the whole repo: the server (Node), the shared drawing code and the web studio (browser, JSX).
import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  { ignores: ['web/dist/**', 'node_modules/**', 'desktop/**', 'dist/**', 'server/vendor/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs,jsx}'],
    // The server hands functions to the browser it drives, so both worlds' names appear in its files.
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: {
      'no-control-regex': 'off', // control characters are stripped from what programs print, on purpose
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['web/**/*.{js,jsx}'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': hooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
];
