import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Fetch-on-mount helpers call setState after an await. Valid React, but the
      // rule is stricter than the codebase needs, so it is reported as a warning.
      'react-hooks/set-state-in-effect': 'warn',
      // Context modules export a Provider and its hook together (common pattern).
      'react-refresh/only-export-components': 'warn',
    },
  },
])
