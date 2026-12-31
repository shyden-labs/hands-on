import type { ViteUserConfig } from 'vitest/config';
import { TEST_KEYS, UNIT_SETUP } from './tests/setup/files.ts';
import { failOnWarnings } from './tests/setup/warnings.ts';

// The unit suite: tests under tests/unit, 1 s per test and hook, no process or
// connection (tests/setup/unit-refusal.ts). `npm run test:coverage` runs the
// same suite with V8 coverage over the TypeScript under game/, scripts/ and workers/, held to one
// overall threshold (shyden-labs/repo-template#149). A type-only import: `defineConfig` only types the object.
export default {
  plugins: [failOnWarnings],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: UNIT_SETUP,
    globalSetup: [TEST_KEYS],
    testTimeout: 1_000,
    // At most half the CPUs: other projects build on the same laptop (shyden-labs/hands-on#331; Jest's CLI docs advise 50% where
    // resources are limited).
    maxWorkers: '50%',
    hookTimeout: 1_000,
    coverage: {
      provider: 'v8',
      include: ['game/**/*.ts', 'scripts/**/*.ts', 'workers/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
} satisfies ViteUserConfig;
