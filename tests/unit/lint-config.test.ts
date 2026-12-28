import { describe, it, expect, vi } from 'vitest';
import { includeIgnoreFile } from 'eslint/config';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

/**
 * The lint and format config comes from the shared package (shyden-labs/repo-template#391,
 * shyden-labs/hands-on#325): this project adds only the files git ignores and keeps no rules of its own.
 * The package loads typescript-eslint, about half a second of CPU, over a unit file's budget, so it is
 * stood in here; CI's lint step runs the real one over the whole tree.
 */

const SHARED = [{ name: 'shared entry 1 (stand-in)' }, { name: 'shared entry 2 (stand-in)' }];
const shyden = vi.fn<(options: { tsconfigRootDir: string }) => typeof SHARED>(() => SHARED);
vi.mock('@shyden-labs/eslint-config', () => ({ default: shyden }));

const { default: config } = await import('../../eslint.config.js');
// Read at import: the unit config clears every mock's calls before each test.
const sharedCalls = [...shyden.mock.calls];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  prettier?: string;
  devDependencies: Record<string, string>;
};

describe('eslint.config.js', () => {
  it('roots the shared config at the repository', () => {
    expect(sharedCalls).toEqual([[{ tsconfigRootDir: ROOT }]]);
  });

  it("ignores what .gitignore does, the session's own folders included, then takes the shared entries unchanged (shyden-labs/hands-on#291)", () => {
    const fromGit = includeIgnoreFile(join(ROOT, '.gitignore'));
    expect(config).toEqual([fromGit, ...SHARED]);
    expect(fromGit.ignores).toEqual(expect.arrayContaining(['**/.superpowers/', 'backups/', 'checks/', '**/coverage/', '**/.cloudflare/']));
  });

  it('keeps no rules of its own', () => {
    expect(
      config.filter((c) => !SHARED.includes(c as (typeof SHARED)[number]) && (c.rules !== undefined || c.languageOptions !== undefined)),
    ).toEqual([]);
  });
});

describe('package.json', () => {
  it('formats with the shared Prettier config and has no file of its own', () => {
    expect([pkg.prettier, existsSync(join(ROOT, '.prettierrc.json'))]).toEqual(['@shyden-labs/eslint-config/prettier', false]);
  });

  it('pins the shared package exactly and no longer lists what it brings', () => {
    expect([
      pkg.devDependencies['@shyden-labs/eslint-config'],
      pkg.devDependencies['@eslint/js'],
      pkg.devDependencies['typescript-eslint'],
    ]).toEqual(['0.6.0', undefined, undefined]);
  });
});

describe("Dependabot's npm entry", () => {
  it('lets our own packages through the cooldown, as the template does (shyden-labs/repo-template#426)', () => {
    const npm = (
      parse(readFileSync(join(ROOT, '.github/dependabot.yml'), 'utf8')) as {
        updates: { 'package-ecosystem': string; cooldown?: { 'default-days'?: number; exclude?: string[] } }[];
      }
    ).updates.find((u) => u['package-ecosystem'] === 'npm');
    expect(npm?.cooldown).toEqual({ 'default-days': 7, exclude: ['@shyden-labs/*'] });
  });
});
