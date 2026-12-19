// The Hands-On hooks for GitHub Copilot in VS Code (shyden-labs/hands-on#34).
import type { Machine } from './hooks.ts';

type Home = Pick<Machine, 'home'> & { env: Record<string, string | undefined> };

export function copilotHooks({ home }: Home): string {
  throw new Error(`Not built yet: ${home}`);
}

export function installCopilot(tools: Pick<Machine, 'root' | 'save'> & Home): string[] {
  throw new Error(`Not built yet: ${tools.root}`);
}

export function copilotContext(text: string): string {
  throw new Error(`Not built yet: ${text}`);
}

export function copilotResumes(stdin: string): boolean {
  throw new Error(`Not built yet: ${stdin}`);
}

export function copilotMessage(stdin: string): string {
  throw new Error(`Not built yet: ${stdin}`);
}
