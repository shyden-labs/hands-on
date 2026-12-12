// npm run settings: every setting the wizard no longer asks, changed at any time (shyden-labs/hands-on#90).
import type { Wizard } from './setup.ts';

/** What changing the settings needs: the copy's files, the player's machine, a terminal and commands. */
export type SettingsTools = Pick<Wizard, 'root' | 'home' | 'env' | 'read' | 'save' | 'write' | 'ask' | 'say' | 'run'>;

/** Shows every setting and changes the ones the player picks. Returns whether it could. */
export function changeSettings({ say }: SettingsTools): Promise<boolean> {
  say('npm run settings is not built yet.');
  return Promise.resolve(false);
}
