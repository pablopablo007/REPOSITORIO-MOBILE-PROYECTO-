// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*'],
  },
  {
    files: ['backend/**/*.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', module: 'readonly', process: 'readonly' } },
  },
  {
    files: ['backend/**'],
    settings: { 'import/ignore': ['prisma'] },
    rules: { 'import/no-unresolved': 'off' },
  },
]);
