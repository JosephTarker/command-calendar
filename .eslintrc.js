require('@rushstack/eslint-config/patch/modern-module-resolution');

module.exports = {
  extends: ['@microsoft/eslint-config-spfx/lib/profiles/react', 'prettier'],
  parserOptions: { tsconfigRootDir: __dirname },
  overrides: [
    {
      files: ['*.ts', '*.tsx'],
      parser: '@typescript-eslint/parser',
      parserOptions: {

        project: './tsconfig.eslint.json',
        ecmaVersion: 2018,
        sourceType: 'module'
      },
      rules: {
        eqeqeq: ['error', 'always', { null: 'ignore' }],
        'no-void': ['error', { allowAsStatement: true }],
        'object-shorthand': ['error', 'always'],
        'prefer-arrow-callback': 'error',
        'no-else-return': ['error', { allowElseIf: false }],
        'no-lonely-if': 'error',
        'no-nested-ternary': 'error',
        'no-param-reassign': ['error', { props: false }],
        'prefer-template': 'error',
        'react/self-closing-comp': 'error',
        'react/jsx-boolean-value': ['error', 'never']
      }
    }
  ]
};
