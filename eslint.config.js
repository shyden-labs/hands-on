/**
 * Lint every code file with the shared rules (shyden-labs/repo-template#391, shyden-labs/hands-on#325): typescript-eslint's
 * strict, type-checked rules on top of ESLint's recommended ones, from @shyden-labs/eslint-config. A finding or an unused
 * disable comment fails `npm run lint`, which runs with no warnings allowed.
 */
import shyden from '@shyden-labs/eslint-config';
import { join } from 'node:path';
import { defineConfig, includeIgnoreFile } from 'eslint/config';

export default defineConfig(
  // What git ignores is not this project's code, so there is one list (ESLint, "Ignore Files"; shyden-labs/hands-on#291).
  includeIgnoreFile(join(import.meta.dirname, '.gitignore')),
  shyden({ tsconfigRootDir: import.meta.dirname }),
);
