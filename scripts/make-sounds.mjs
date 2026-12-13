// Writes Hands-On's two sound files from game/sound-files.ts (shyden-labs/hands-on#167, shyden-labs/hands-on#168).
// Run it again only to change a sound: node scripts/make-sounds.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beeps, levelUp, wav } from '../game/sound-files.ts';

const folder = join(import.meta.dirname, '..', 'sounds');
writeFileSync(join(folder, 'warning.wav'), wav(beeps()));
writeFileSync(join(folder, 'success.wav'), wav(levelUp()));
