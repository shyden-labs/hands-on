// npm run settings: every setting the wizard no longer asks, changed at any time (shyden-labs/hands-on#90).
import { installClaudeCode } from './hooks.ts';
import { CHOICES, choose, tellTheAi, type Menu, type Wizard } from './setup.ts';

/** What changing the settings needs: the copy's files, the player's machine, a terminal and commands. */
export type SettingsTools = Pick<Wizard, 'root' | 'home' | 'env' | 'read' | 'save' | 'write' | 'ask' | 'say' | 'run'>;

interface Player {
  name: string;
  zone?: string;
  about?: string;
}
interface Chosen {
  call?: string;
  pronouns?: string;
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
    `  4. Pronouns: ${chosen.pronouns ?? 'none, so the AI uses they/them'}`,
    `  5. Coding AI: ${words(CHOICES.ai, chosen.ai)}`,
    `  6. Hands-on mode: ${words(CHOICES.mode, chosen.mode)}`,
    `  7. In fully hands-on, the AI may: ${words(CHOICES.fullyHandsOn, chosen.fullyHandsOn)}`,
    `  8. Notifications: ${words(CHOICES.notify, chosen.notify)}`,
    `  9. Sound: ${chosen.sound === false ? 'off' : 'on'}`,
  ];
}

/** Asks a yes or no question until it gets one; Enter means yes. */
async function yes({ ask }: Pick<Wizard, 'ask'>, question: string): Promise<boolean> {
  for (;;) {
    const answer = (await ask(`${question} (Y/n) `)).trim().toLowerCase();
    if (['', 'y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
  }
}

/** A typed line, trimmed; nothing typed gives undefined. */
const typed = async ({ ask }: Pick<Wizard, 'ask'>, question: string) => (await ask(question)).trim() || undefined;

/** Asks for the one setting picked, and gives back both files as they should now be. */
async function change(tools: SettingsTools, pick: string, player: Player, chosen: Chosen): Promise<[Player, Chosen]> {
  const { name } = player;
  switch (pick) {
    case '1':
      return [{ ...player, name: (await typed(tools, `What name should your page show? (press Enter to keep ${name}) `)) ?? name }, chosen];
    case '2': {
      const { about: _old, ...rest } = player;
      const about = await typed(tools, 'A line about you, shown under your name (press Enter for none): ');
      return [{ ...rest, ...(about && { about }) }, chosen];
    }
    case '3':
      return [player, { ...chosen, call: (await typed(tools, `What should the AI call you? (press Enter for ${name}) `)) ?? name }];
    case '4': {
      const { pronouns: _old, ...rest } = chosen;
      const pronouns = await typed(
        tools,
        'Your pronouns, such as she/her, he/him or they/them (press Enter for none; the AI then uses they/them): ',
      );
      return [player, { ...rest, ...(pronouns && { pronouns }) }];
    }
    case '5':
      return [player, { ...chosen, ai: await choose(tools, 'Which coding AI do you use?', CHOICES.ai, false) }];
    case '6':
      return [player, { ...chosen, mode: await choose(tools, 'How hands-on by default?', CHOICES.mode, true) }];
    case '7':
      return [
        player,
        { ...chosen, fullyHandsOn: await choose(tools, 'In fully hands-on, what may the AI still do itself?', CHOICES.fullyHandsOn, true) },
      ];
    case '8':
      return [player, { ...chosen, notify: await choose(tools, 'When should the AI notify you that it needs you?', CHOICES.notify, true) }];
    default:
      return [player, { ...chosen, sound: await yes(tools, 'Play a sound when the AI needs you?') }];
  }
}

const read = (tools: SettingsTools, name: string): unknown => {
  const text = tools.read(`${tools.root}/${name}`);
  return text ? JSON.parse(text) : {};
};

/** Shows every setting and changes the ones the player picks. Returns whether it could. */
export async function changeSettings(tools: SettingsTools): Promise<boolean> {
  const { say, write, run } = tools;
  const before = [read(tools, 'player.json') as Partial<Player>, read(tools, 'choices.json') as Chosen] as const;
  if (!before[0].name || !before[1].ai) {
    say('This copy is not set up yet. Run npm run setup first.');
    return false;
  }
  let [player, chosen]: [Player, Chosen] = [{ ...before[0], name: before[0].name }, before[1]];
  for (;;) {
    for (const line of list(player, chosen)) say(line);
    const pick = (await tools.ask('Type a number to change it, or press Enter to finish: ')).trim();
    if (!pick) break;
    if (!/^[1-9]$/.test(pick)) continue;
    [player, chosen] = await change(tools, pick, player, chosen);
  }
  const playerChanged = JSON.stringify(player) !== JSON.stringify(before[0]);
  const chosenChanged = JSON.stringify(chosen) !== JSON.stringify(before[1]);
  if (playerChanged) write('player.json', `${JSON.stringify(player)}\n`);
  if (chosenChanged) write('choices.json', `${JSON.stringify(chosen)}\n`);
  if (chosen.ai && chosen.ai !== before[1].ai) {
    tellTheAi(tools, chosen.ai);
    if (chosen.ai === 'claude-code') {
      installClaudeCode(tools);
      say("Claude Code's own alerts are off: Hands-On alerts you when your choices allow it.");
    }
  }
  if (playerChanged) {
    // The page shows the name and the line, so it is built again with them.
    run('node', ['record.mjs', '--publish']);
    say('Saved. Your page is being built again with the change.');
  } else say(chosenChanged ? 'Saved.' : 'Nothing changed.');
  return true;
}
