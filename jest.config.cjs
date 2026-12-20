module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts', '<rootDir>/tests/**/*.test.tsx'],
  clearMocks: true,
  restoreMocks: true,
  transform: { '\\.tsx?$': '<rootDir>/tests/transform-ts.cjs' },
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/dev.tsx'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'json-summary'],
  coverageThreshold: { global: { statements: 90, lines: 95, functions: 95, branches: 75 }, './src/lesSettings.ts': { statements: 90, lines: 95, functions: 95, branches: 90 } },
}
