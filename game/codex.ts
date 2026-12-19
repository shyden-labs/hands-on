// The Hands-On hooks for OpenAI Codex (shyden-labs/hands-on#31).
import type { Machine } from './hooks.ts';

type Home = Pick<Machine, 'home'> & { env: Record<string, string | undefined> };

export function codexFiles(at: Home): { instructions: string; hooks: string; config: string } {
  throw new Error(`Not built yet: ${JSON.stringify(at)}`);
}

export function withoutOwnAlerts(toml: string): string | undefined {
  throw new Error(`Not built yet: ${JSON.stringify(toml)}`);
}

export function installCodex(tools: Pick<Machine, 'root' | 'read' | 'save'> & Home): string[] {
  throw new Error(`Not built yet: ${JSON.stringify(tools)}`);
}

export function codexMessage(stdin: string): string {
  throw new Error(`Not built yet: ${JSON.stringify(stdin)}`);
}

export function desktopAlert(
  alert: { show: boolean; sound: boolean },
  message: string,
  platform: string,
): { command: string; args: string[]; env?: Record<string, string> } | undefined {
  throw new Error(`Not built yet: ${JSON.stringify([alert, message, platform])}`);
}
