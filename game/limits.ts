// Days the AI could not be used: a usage limit was reached, or a payment lapsed. The streak is suspended on them.
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

export type State = 'waiting' | 'checked';
interface Saved {
  looked: number;
  days: Record<string, State>;
}

const DAY = 86_400_000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const start = (day: string): number => Date.parse(`${day}T00:00Z`);

/** The player's local time, as YYYY-MM-DDTHH:MM. */
export const localTime = (date: Date): string => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

const resetDate = /resets (?:on )?(?<month>[A-Z][a-z]{2})[a-z]* (?<day>\d{1,2})/;
const resetTime = /resets (?:at )?(?<hour>\d{1,2})(?::(?<minute>\d\d))?\s*(?<half>am|pm)/i;

/** When a limit that was reached at `at` says it resets, as the start of that day. */
function resetDay(said: string, at: string): number {
  const from = start(at.slice(0, 10));
  const date = resetDate.exec(said)?.groups;
  const month = MONTHS.indexOf(String(date?.['month']).toLowerCase());
  if (month >= 0) {
    const on = (year: number) => Date.UTC(year, month, Number(date?.['day']));
    const year = Number(at.slice(0, 4));
    return on(year) < from ? on(year + 1) : on(year);
  }
  const time = resetTime.exec(said)?.groups;
  if (!time) return from;
  const hour = (Number(time['hour']) % 12) + (time['half']?.toLowerCase() === 'pm' ? 12 : 0);
  const resets = hour * 60 + Number(time['minute'] ?? 0);
  return resets < Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16)) ? from + DAY : from;
}

/** The days one message costs: from the day it was shown to the day it says it resets, or to when work began again. */
export function daysLost(said: string, at: string, backOn: string): string[] {
  const lapsed = /subscription|payment is past due/i.test(said);
  if (!lapsed && !/limit/i.test(said)) return [];
  const from = start(at.slice(0, 10));
  // A limit never runs longer than a month, whatever a message seems to say.
  const end = Math.min(lapsed ? start(backOn) : resetDay(said, at), from + 31 * DAY);
  return Array.from({ length: Math.max(0, (end - from) / DAY) + 1 }, (_, i) => new Date(from + i * DAY).toISOString().slice(0, 10));
}

const save = (file: string, saved: Saved) => {
  writeFileSync(file, `${JSON.stringify(saved, null, 1)}\n`);
};

interface Message {
  timestamp?: string;
  message?: { content?: string | { text?: string }[] };
}

/** What one log says about limits: the local time of each message, and its words. */
function* messages(lines: string): Generator<{ at: string; said: string }> {
  for (const line of lines.split('\n').filter(Boolean)) {
    const { timestamp, message } = JSON.parse(line) as Message;
    if (!timestamp) continue;
    const content = message?.content ?? '';
    const said = typeof content === 'string' ? content : content.map((part) => part.text ?? '').join(' ');
    yield { at: localTime(new Date(timestamp)), said };
  }
}

/**
 * Looks through the AI's own logs for limit messages since the last look, and keeps the days in `file` as
 * { "2026-12-20": "waiting" | "checked" }. Only dates are kept, nothing anyone wrote. `since` is the first day scored,
 * and `search` gives the lines of a log that are error messages.
 */
export function suspendedDays(look: {
  file: string;
  logs: string;
  search: (path: string) => string;
  since: string;
  today: string;
  logDays: string[];
}): Record<string, State> {
  const { file, logs, since, today, logDays } = look;
  const saved = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Saved) : { looked: 0, days: {} };
  const started = Date.now();
  const from = Math.max(saved.looked, start(since)) - DAY;
  const names = existsSync(logs) ? readdirSync(logs, { recursive: true, encoding: 'utf8' }) : [];
  for (const path of names.filter((name) => name.endsWith('.jsonl')).map((name) => `${logs}/${name}`)) {
    try {
      accessSync(path, constants.R_OK);
      if (statSync(path).mtimeMs < from) continue;
      for (const { at, said } of messages(look.search(path))) {
        const day = at.slice(0, 10);
        if (day < since) continue;
        for (const lost of daysLost(said, at, logDays.find((d) => d > day) ?? today)) saved.days[lost] ??= 'waiting';
      }
    } catch {
      // The search found nothing in this file, or it cannot be read: either way there is nothing to learn from it.
    }
  }
  save(file, { ...saved, looked: started });
  return saved.days;
}

/** Marks every suspended day before today as checked for work done without the AI. */
export function markChecked(file: string, today: string): void {
  const saved = JSON.parse(readFileSync(file, 'utf8')) as Saved;
  for (const day of Object.keys(saved.days)) if (day < today) saved.days[day] = 'checked';
  save(file, saved);
}
