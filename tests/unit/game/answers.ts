import type { Entry } from '../../../game/types.ts';

/** One right answer, with anything about it changed. */
export const code = (over: Partial<Entry> = {}): Entry => ({
  at: '2026-12-14T10:00',
  kind: 'code',
  project: 'demo',
  title: 'A piece',
  language: 'TypeScript',
  topics: [],
  ok: true,
  lines: 3,
  blanks: 0,
  ...over,
});

export const times = (n: number, over: Partial<Entry> = {}): Entry[] => Array.from({ length: n }, () => code(over));
