import tseslint from 'typescript-eslint';

export default tseslint.config(...tseslint.configs.recommended, {
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    'no-console': 'error',
    'no-restricted-imports': ['error', { patterns: ['../*'] }],
    'max-lines-per-function': ['error', { max: 50 }],
  },
});
