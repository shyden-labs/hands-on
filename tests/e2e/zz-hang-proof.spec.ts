// Scratch measurement for shyden-labs/hands-on#320, removed before merging: a check that hangs for 25 minutes,
// past every limit, to show whether a hung run keeps its shard report.
import { test } from '@playwright/test';

test('hangs past every limit (shyden-labs/hands-on#320 measurement)', async ({ page }) => {
  test.setTimeout(0);
  await page.waitForTimeout(25 * 60 * 1000);
});
