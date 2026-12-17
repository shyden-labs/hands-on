import { defineConfig } from '@playwright/test';
import { reports } from './reports.ts';

/**
 * Merges every CI shard's blob report into the JSON report and the assertion counts the one-suite check reads, as
 * Playwright's sharding guide does (playwright.dev/docs/test-sharding, shyden-labs/hands-on#251).
 */
export default defineConfig({ testDir: '.', reporter: reports });
