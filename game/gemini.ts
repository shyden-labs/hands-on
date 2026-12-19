// The Hands-On hooks for Gemini CLI (shyden-labs/hands-on#33).
import type { Machine } from './hooks.ts';

export function installGemini(tools: Pick<Machine, 'root' | 'home' | 'read' | 'save'>): string[] {
  throw new Error(`Not built yet: ${tools.root}`);
}

export function geminiContext(text: string): string {
  throw new Error(`Not built yet: ${text}`);
}

export function geminiResumes(stdin: string): boolean {
  throw new Error(`Not built yet: ${stdin}`);
}

export function geminiMessage(stdin: string): string {
  throw new Error(`Not built yet: ${stdin}`);
}
