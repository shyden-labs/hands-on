import { chmodSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { daysLost, markChecked, suspendedDays } from '../../../game/limits.ts';

it('suspends every day until a limit resets', () => {
  const said = "You've hit your monthly spend limit · your weekly limit resets Dec 1 at 3pm (Asia/Jakarta)";
  expect(daysLost(said, '2026-11-29T20:00', '2026-12-05')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01']);
  expect(daysLost("You've hit your limit · resets 3pm (Asia/Jakarta)", '2026-12-11T10:00', '2026-12-20')).toEqual(['2026-12-11']);
  expect(daysLost("You've hit your limit · resets 3am (Asia/Jakarta)", '2026-12-11T22:00', '2026-12-20')).toEqual([
    '2026-12-11',
    '2026-12-12',
  ]);
  expect(daysLost('Your weekly limit resets Jan 2 at 9am', '2026-12-31T22:00', '2027-02-01')).toEqual([
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
  ]);
});

it('reads the minutes of a reset time, and suspends one day when no reset is named', () => {
  expect(daysLost('limit · resets 10:30pm', '2026-12-11T22:40', '2026-12-20')).toEqual(['2026-12-11', '2026-12-12']);
  expect(daysLost('limit · resets 10:30pm', '2026-12-11T22:20', '2026-12-20')).toEqual(['2026-12-11']);
  expect(daysLost('limit reached', '2026-12-11T22:20', '2026-12-20')).toEqual(['2026-12-11']);
  expect(daysLost('limit · resets Foo 3', '2026-12-11T22:20', '2026-12-20')).toEqual(['2026-12-11']);
});

it('suspends every day of a lapsed payment until work starts again, and never more than a month', () => {
  const said = "Claude Code can't use your Claude subscription, usually because a payment is past due";
  expect(daysLost(said, '2026-12-11T10:00', '2026-12-13')).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
  expect(daysLost(said, '2026-12-11T10:00', '2027-12-13')).toHaveLength(32);
});

it('suspends nothing for an ordinary error', () => {
  expect(daysLost('API Error: Connection lost mid-response.', '2026-12-11T10:00', '2026-12-13')).toEqual([]);
});

/** A folder of session logs holding one file for each name, and where to keep what is found. */
function folder(logs: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'limits-'));
  mkdirSync(join(root, 'logs'));
  for (const [name, text] of Object.entries(logs)) writeFileSync(join(root, 'logs', name), text);
  return { logs: join(root, 'logs'), file: join(root, 'limits.json') };
}
const line = (content: unknown, timestamp: string | undefined = '2026-12-12T05:00:00Z') =>
  JSON.stringify({ timestamp, message: { content } });
const read = (path: string) => readFileSync(path, 'utf8');
const look = (at: { logs: string; file: string }, search: (path: string) => string = read) =>
  suspendedDays({ ...at, search, since: '2026-12-11', today: '2026-12-14', logDays: ['2026-12-11', '2026-12-13'] });

it("finds the suspended days in the AI's own logs, whichever way a message is stored", () => {
  const at = folder({
    'a.jsonl': `${line([{ text: 'limit reached' }, {}])}\n\n`,
    'b.jsonl': line('a payment is past due', '2026-12-12T05:00:00Z'),
    'c.txt': line('limit reached', '2026-12-14T05:00:00Z'),
  });
  expect(look(at)).toEqual({ '2026-12-12': 'waiting', '2026-12-13': 'waiting' });
  expect(JSON.parse(read(at.file))).toMatchObject({ days: { '2026-12-12': 'waiting', '2026-12-13': 'waiting' } });
});

it('waits until today for a lapsed payment when no work has been recorded since', () => {
  expect(Object.keys(look(folder({ 'a.jsonl': line('a payment is past due', '2026-12-13T05:00:00Z') })))).toEqual([
    '2026-12-13',
    '2026-12-14',
  ]);
});

it('passes over what it cannot use: old days, no time, no message, and files it cannot read', () => {
  const at = folder({
    'old.jsonl': line('limit', '2026-12-01T05:00:00Z'),
    'empty.jsonl': `${JSON.stringify({ timestamp: '2026-12-12T05:00:00Z' })}\n${JSON.stringify({ message: { content: 'limit' } })}`,
    'locked.jsonl': line('limit'),
    'torn.jsonl': '{',
  });
  chmodSync(join(at.logs, 'locked.jsonl'), 0);
  expect(look(at)).toEqual({});
  expect(look({ ...at, logs: join(at.logs, 'missing') })).toEqual({});
});

it('does not read a log that has not changed since the last look', () => {
  const at = folder({ 'a.jsonl': line('limit') });
  utimesSync(join(at.logs, 'a.jsonl'), new Date('2026-12-01'), new Date('2026-12-01'));
  expect(look(at)).toEqual({});
});

it('marks every suspended day before today as checked, and a later look leaves it so', () => {
  const at = folder({ 'a.jsonl': line('limit') });
  writeFileSync(at.file, JSON.stringify({ looked: 0, days: { '2026-12-12': 'waiting', '2026-12-14': 'waiting' } }));
  markChecked(at.file, '2026-12-14');
  expect(look(at)).toEqual({ '2026-12-12': 'checked', '2026-12-14': 'waiting' });
});
