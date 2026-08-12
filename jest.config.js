'use strict';

module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  moduleNameMapper: {
    '^@microsoft/sp-http$': '<rootDir>/tests/mocks/spHttp.ts',
    '^@microsoft/sp-core-library$': '<rootDir>/tests/mocks/spCoreLibrary.ts'
  },
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'commonjs',
          target: 'es2018',
          moduleResolution: 'node',
          esModuleInterop: true,
          strict: true,
          types: ['jest', 'node']
        }
      }
    ]
  }
};
