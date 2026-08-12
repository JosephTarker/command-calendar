module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: './tsconfig.eslint.json',
    ecmaVersion: 2018,
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  plugins: ['sonarjs'],
  extends: ['plugin:sonarjs/recommended-legacy'],
  env: { browser: true, es2018: true },
};
