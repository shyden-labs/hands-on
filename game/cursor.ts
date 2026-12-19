// The Hands-On hooks for Cursor, now Grok Build (shyden-labs/hands-on#32).
import type { Machine } from './hooks.ts';

export function installCursor(tools: Pick<Machine, 'root' | 'home' | 'read' | 'save'>): string[] {
  throw new Error(`Not built yet: ${tools.root}`);
}

export function cursorContext(text: string): string {
  throw new Error(`Not built yet: ${text}`);
}

export function cursorMessage(stdin: string): string | undefined {
  throw new Error(`Not built yet: ${stdin}`);
}
