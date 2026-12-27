import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist', 'test-results', 'playwright-report', 'public'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    rules: {
      // `const { a, ...rest } = x` is how a property is left out.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],

      // Warnings for now: these point at code that the storage, preview and diagram work rewrites.
      // Change them to errors when the warnings are gone.
      '@typescript-eslint/no-explicit-any': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/static-components': 'warn',
    },
  },
  {
    // Paged.js has no types.
    files: ['types/pagedjs.d.ts', 'lib/pagedTable*Handler.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
);
