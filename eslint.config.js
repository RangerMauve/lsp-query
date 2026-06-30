import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';

export default defineConfig({
  files: ['**/*.{js,ts}'],
  languageOptions: {
    globals: globals.node,
  },
  extends: [js.configs.recommended, tseslint.configs.recommended, eslintPluginPrettierRecommended],
});
