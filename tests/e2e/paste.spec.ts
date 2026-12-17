// For an AI that reads no files: the skill as one block of text to paste in, built from SKILL.md (shyden-labs/hands-on#28).
import { readFileSync } from 'node:fs';
import { contrast, expect, test } from './player.ts';

const SKILL = readFileSync('skills/hands-on/SKILL.md', 'utf8');

test('the page offers the whole skill to paste, word for word, and says it is untested and enforces nothing', async ({
  player,
  context,
}) => {
  const paste = player.locator('#paste');
  const block = paste.locator('pre');
  await expect(block).toBeHidden();
  await paste.locator('summary').click();
  await expect(block).toBeVisible();
  expect(await block.textContent(), 'the block is SKILL.md, unchanged').toBe(SKILL);
  await expect(paste).toContainText('Nothing is enforced');
  await expect(paste).toContainText('untested');
  for (const text of [paste.locator('summary'), paste.locator('p'), block])
    expect.soft(await contrast(text.first()), (await text.first().textContent())?.slice(0, 40)).toBeGreaterThanOrEqual(4.5);
  await paste.getByRole('button', { name: 'Copy the rules' }).click();
  await expect(paste.getByRole('status')).toHaveText('Copied');
  // Read back the way a person would: paste with the keyboard into a text box. No clipboard permission is needed, and
  // Playwright's browsers differ in the ones they know (1.65: Firefox none, WebKit read only) (shyden-labs/hands-on#251).
  const box = await context.newPage();
  await box.setContent('<textarea aria-label="Paste here"></textarea>');
  const area = box.getByRole('textbox', { name: 'Paste here' });
  await area.click();
  await box.keyboard.press('ControlOrMeta+V');
  await expect(area, 'what is copied is SKILL.md, unchanged').toHaveValue(SKILL);
});
