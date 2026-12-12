// A copy's daily look for a newer Hands-On release (shyden-labs/hands-on#66). Not written yet: the tests come first.
import type { Tools } from './update.ts';

export function follow(tools: Tools & { env: Record<string, string | undefined> }): boolean {
  tools.say('Not written yet.');
  return false;
}
