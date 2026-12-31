// The install can make a copy under a name other than hands-on (shyden-labs/hands-on#336), so a second, brand-new copy
// can sit beside an existing one and nothing is ever deleted to make room for it. HANDS_ON_REPO names it; unset or
// empty, the copy is hands-on, as before. GitHub allows letters, digits, '.', '-' and '_' in a repository name.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const sh = readFileSync('install.sh', 'utf8');
const ps1 = readFileSync('install.ps1', 'utf8');
const code = (script: string) =>
  script
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

test('install.sh names the copy from HANDS_ON_REPO, hands-on when it is unset or empty', () => {
  expect(sh).toMatch(/^COPY_NAME="\$\{HANDS_ON_REPO:-hands-on\}"$/m);
  expect(sh).toMatch(/^COPY="\$HOME\/\$COPY_NAME"$/m);
});

test('install.sh refuses a copy name GitHub would not take, before it installs anything', () => {
  const check = sh.indexOf('case "$COPY_NAME" in');
  expect(check).toBeGreaterThan(sh.indexOf('fail() {'));
  expect(check).toBeLessThan(sh.indexOf("say 'This installs Hands-On."));
  const block = sh.slice(check, sh.indexOf('esac', check));
  expect(block).toContain("  ''|.|..|*[!A-Za-z0-9._-]*) fail ");
  expect(sh).toMatch(/^\[ \$\{#COPY_NAME\} -le 100 \] \|\| fail /m);
});

test('install.sh looks for, downloads and makes the copy under its name', () => {
  expect(sh).toContain('gh repo view "$account/$COPY_NAME"');
  expect(sh).toContain('gh repo clone "$account/$COPY_NAME" "$COPY"');
  expect(sh).toContain('gh repo create "$COPY_NAME" --template "$TEMPLATE"');
});

test('install.ps1 names the copy from HANDS_ON_REPO, hands-on when it is unset or empty', () => {
  expect(ps1).toMatch(/^\$copyName = if \(\$env:HANDS_ON_REPO\) \{ \$env:HANDS_ON_REPO \} else \{ 'hands-on' \}$/m);
  expect(ps1).toMatch(/^\s+Name\s+= \$copyName$/m);
  expect(ps1).toMatch(/^\s+Copy\s+= Join-Path \$HOME \$copyName$/m);
});

test('install.ps1 refuses a copy name GitHub would not take, before it installs anything', () => {
  const check = ps1.indexOf("if ($script:HandsOn.Name -notmatch '^[A-Za-z0-9._-]{1,100}$'");
  expect(check).toBeGreaterThan(ps1.indexOf('function Exit-HandsOn'));
  expect(ps1.slice(check, check + 200)).toMatch(/-or \$script:HandsOn\.Name -in '\.', '\.\.'\) \{ Exit-HandsOn /);
});

test('install.ps1 looks for, downloads and makes the copy under its name', () => {
  expect(ps1).toContain('& gh repo view "$account/$($script:HandsOn.Name)"');
  expect(ps1).toContain('& gh repo clone "$account/$($script:HandsOn.Name)" $copy');
  expect(ps1).toContain('& gh repo create $script:HandsOn.Name --template $script:HandsOn.Template');
});

test.each([
  ['install.sh', sh],
  ['install.ps1', ps1],
])('%s never assumes the copy is called hands-on', (_name, script) => {
  const body = code(script);
  expect(body).not.toMatch(/\$account\/hands-on/);
  expect(body).not.toMatch(/gh repo create hands-on/);
  expect(body).not.toMatch(/your hands-on|a hands-on repository/);
});
