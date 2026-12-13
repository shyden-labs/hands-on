// npm run settings: every setting the wizard no longer asks, changed at any time (shyden-labs/hands-on#90).
import { agreeToChange, aiFiles, backUp, backupReport, LEFT_AS_IT_WAS, type Backup } from './consent.ts';
import { installClaudeCode } from './hooks.ts';
import { CHOICES, choose, NEEDED, needed, tellTheAi, type Menu, type Wizard } from './setup.ts';

/** What changing the settings needs: the copy's files, the player's machine, a terminal and commands. */
export type SettingsTools = Pick<
  Wizard,
  'root' | 'home' | 'env' | 'read' | 'save' | 'write' | 'ask' | 'say' | 'run' | 'exists' | 'pause' | 'now' | 'playSound'
>;

interface Player {
  name: string;
  zone?: string;
  about?: string;
}
interface Chosen {
  call?: string;
  ai?: string;
  mode?: string;
  fullyHandsOn?: string;
  notify?: string;
  sound?: boolean;
}

/** A menu's words for a saved value. */
const words = (menu: Menu, value: string | undefined) => menu.find(([, v]) => v === value)?.[0] ?? 'not set';

/** The list the player picks from, numbered as the questions below. */
function list(player: Player, chosen: Chosen): string[] {
  return [
    'Your settings:',
    `  1. Name: ${player.name}`,
    `  2. A line about you: ${player.about ?? 'none'}`,
    `  3. What the AI calls you: ${chosen.call ?? player.name}`,
    `  4. Coding AI: ${words(CHOICES.ai, chosen.ai)}`,
    `  5. Hands-on mode: ${words(CHOICES.mode, chosen.mode)}`,
    `  6. In fully hands-on, the AI may: ${words(CHOICES.fullyHandsOn, chosen.fullyHandsOn)}`,
    `  7. Notifications: ${words(CHOICES.notify, chosen.notify)}`,
    `  8. Sound: ${chosen.sound === false ? 'off' : 'on'}`,
  ];
}

/** Asks a yes or no question until it gets one: a required question, so Enter alone asks again. */
async function yes({ ask, say }: Pick<Wizard, 'ask' | 'say'>, question: string): Promise<boolean> {
  for (;;) {
    const answer = (await ask(`${question} (y/n) `)).trim().toLowerCase();
    if (!answer) say(NEEDED);
    if (['y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
  }
}

/** An optional question's typed line, trimmed; Enter alone gives undefined. */
const typed = async ({ ask }: Pick<Wizard, 'ask'>, question: string) => (await ask(question)).trim() || undefined;

/** Asks for the one setting picked, and gives back both files as they should now be. */
async function change(tools: SettingsTools, pick: string, player: Player, chosen: Chosen): Promise<[Player, Chosen]> {
  const { name } = player;
  switch (pick) {
    case '1':
      return [{ ...player, name: await needed(tools, 'What name should your page show? ') }, chosen];
    case '2': {
      const { about: _old, ...rest } = player;
      const about = await typed(tools, 'A short line about yourself for your page, such as Learning Rust (Press Enter for none): ');
      return [{ ...rest, ...(about && { about }) }, chosen];
    }
    case '3':
      return [
        player,
        { ...chosen, call: (await typed(tools, `What should the AI call you? (Press Enter for none: it uses ${name}) `)) ?? name },
      ];
    case '4':
      return [player, { ...chosen, ai: await choose(tools, 'Which coding AI do you use?', CHOICES.ai) }];
    case '5':
      return [player, { ...chosen, mode: await choose(tools, 'How hands-on by default?', CHOICES.mode) }];
    case '6':
      return [
        player,
        { ...chosen, fullyHandsOn: await choose(tools, 'In fully hands-on, what may the AI still do itself?', CHOICES.fullyHandsOn) },
      ];
    case '7':
      return [player, { ...chosen, notify: await choose(tools, 'When should the AI notify you that it needs you?', CHOICES.notify) }];
    default:
      return [player, { ...chosen, sound: await yes(tools, 'Play a sound when the AI needs you?') }];
  }
}

const read = (tools: SettingsTools, name: string): unknown => {
  const text = tools.read(`${tools.root}/${name}`);
  return text ? JSON.parse(text) : {};
};

/**
 * A new AI is changed only after a warning, a wait and a yes, with its files backed up first
 * (shyden-labs/hands-on#165). On a no the choice stays with the AI that was set up, so it never names one Hands-On is
 * not in. Gives the choices to save and what was backed up.
 */
async function changeAi(tools: SettingsTools, chosen: Chosen, was: string): Promise<{ chosen: Chosen; backups: Backup[] }> {
  if (!chosen.ai || chosen.ai === was) return { chosen, backups: [] };
  const files = aiFiles(chosen.ai, tools);
  // Hands-On's own sound setting holds for the warning (shyden-labs/hands-on#167).
  const sound = chosen.sound === false ? undefined : () => tools.playSound('warning');
  if (files.length > 0 && !(await agreeToChange({ ...tools, sound }, files))) {
    tools.say(LEFT_AS_IT_WAS);
    return { chosen: { ...chosen, ai: was }, backups: [] };
  }
  const backups = backUp(tools, files);
  tellTheAi(tools, chosen.ai);
  if (chosen.ai === 'claude-code') {
    installClaudeCode(tools);
    tools.say("Claude Code's own alerts are off: Hands-On alerts you when your choices allow it.");
  }
  return { chosen, backups };
}

/** Shows every setting and changes the ones the player picks. Returns whether it could. */
export async function changeSettings(tools: SettingsTools): Promise<boolean> {
  const { say, write, run } = tools;
  const before = [read(tools, 'player.json') as Partial<Player>, read(tools, 'choices.json') as Chosen] as const;
  if (!before[0].name || !before[1].ai) {
    say('This copy is not set up yet. Run npm run setup first.');
    return false;
  }
  // Pronouns an older copy saved are dropped: the AI calls the player by the name they chose (shyden-labs/hands-on#126).
  const { pronouns: _dropped, ...saved } = before[1] as Chosen & { pronouns?: string };
  let [player, chosen]: [Player, Chosen] = [{ ...before[0], name: before[0].name }, saved];
  for (;;) {
    for (const line of list(player, chosen)) say(line);
    const pick = (await tools.ask('Type a number to change it, or press Enter to finish: ')).trim();
    if (!pick) break;
    if (!/^[1-8]$/.test(pick)) continue;
    [player, chosen] = await change(tools, pick, player, chosen);
  }
  const changed = await changeAi(tools, chosen, before[1].ai);
  chosen = changed.chosen;
  const { backups } = changed;
  const playerChanged = JSON.stringify(player) !== JSON.stringify(before[0]);
  const chosenChanged = JSON.stringify(chosen) !== JSON.stringify(before[1]);
  if (playerChanged) write('player.json', `${JSON.stringify(player)}\n`);
  if (chosenChanged) write('choices.json', `${JSON.stringify(chosen)}\n`);
  if (playerChanged) {
    // The page shows the name and the line, so it is built again with them.
    run('node', ['record.mjs', '--publish']);
    say('Saved. Your page is being built again with the change.');
  } else say(chosenChanged ? 'Saved.' : 'Nothing changed.');
  // Last, so it is the thing seen at the end: what was backed up, and where (shyden-labs/hands-on#165).
  for (const line of backupReport(backups, tools.home)) say(line);
  return true;
}
