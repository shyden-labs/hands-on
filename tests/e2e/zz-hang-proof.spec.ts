// Scratch measurement for shyden-labs/hands-on#320, never merged: a check that hangs for
// 25 minutes, past the job's limit, to see whether the shard report survives a hang.
import { test } from '@playwright/test';

test('hangs past the job limit (shyden-labs/hands-on#320 measurement)', async ({ page }) => {
  test.setTimeout(0);
  await page.waitForTimeout(25 * 60 * 1000);
});
