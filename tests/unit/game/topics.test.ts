// The 16 skills added in shyden-labs/hands-on#40.
import { expect, it } from 'vitest';
import { TOPICS } from '../../../game/list.ts';

const NEW = ['performance', 'concurrency', 'recursion', 'parsing', 'validation', 'auth', 'i18n', 'logging'];
NEW.push('git', 'caching', 'config', 'files', 'dates', 'state', 'algorithms', 'docs');

it('offers the 16 skills added in #40', () => {
  expect(TOPICS.map(([id]) => id)).toEqual(expect.arrayContaining(NEW));
});
