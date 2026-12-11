import { readFileSync } from 'node:fs';
import { expect, test } from './player.ts';

const SQUARE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('the owner can make a profile picture, and visitors are never offered it', async ({ player }) => {
  const change = player.getByRole('button', { name: 'Change picture' });
  await expect(change).toBeHidden();
  await player.goto(`${player.url()}#picture`);
  await player.reload();
  await change.click();
  const choosing = player.waitForEvent('filechooser');
  await player.getByText('Upload a picture').click();
  await (await choosing).setFiles({ name: 'me.png', mimeType: 'image/png', buffer: SQUARE });
  await expect(player.locator('#crop')).toBeVisible();
  const saving = player.waitForEvent('download');
  await player.locator('#keep').click();
  const picture = await saving;
  expect(picture.suggestedFilename()).toBe('photo.jpg');
  expect(
    readFileSync(await picture.path())
      .subarray(0, 3)
      .toString('hex'),
  ).toBe('ffd8ff');
  await expect(player.locator('#said')).toContainText('photo.jpg');
});
