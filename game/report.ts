// The page's bug link (shyden-labs/hands-on#154). Put into the page as its own source, so it uses nothing from outside.

/** What the visitor's browser says about itself: its user agent, and its brands where it gives them. */
export interface Agent {
  userAgent: string;
  brands?: { brand: string; version: string }[] | undefined;
}

/** The bug form's link, with the version, the system and the browser filled in where they can be told. */
export function reportLink(version: string, agent: Agent): string {
  const form = 'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml';
  const ua = agent.userAgent;
  // iPhones and iPads say "like Mac OS X", and Android says Linux, so those are looked for first.
  const systems: [RegExp, string][] = [
    [/iPhone|iPad|iPod/, 'iOS'],
    [/Android/, 'Android'],
    [/CrOS/, 'ChromeOS'],
    [/Windows/, 'Windows'],
    [/Macintosh|Mac OS X/, 'macOS'],
    [/Linux/, 'Linux'],
  ];
  const system = systems.find(([pattern]) => pattern.test(ua))?.[1] ?? '';
  // A Chromium browser names itself among its brands; the others only in the user agent.
  const named = (agent.brands ?? []).filter(({ brand }) => !/Not.?A.?Brand/i.test(brand));
  const brand = named.find(({ brand }) => brand !== 'Chromium') ?? named[0];
  const fromAgent = (
    [
      [/Edg\/(\d+)/, 'Edge'],
      [/Firefox\/(\d+)/, 'Firefox'],
      [/Chrome\/(\d+)/, 'Chrome'],
      // Safari alone says Version/; Chrome and Edge, whose user agents also say Safari, are found first.
      [/Version\/([\d.]+)/, 'Safari'],
    ] as const
  )
    .map(([pattern, name]) => {
      const found = pattern.exec(ua);
      return found ? `${name} ${found.slice(1).join('')}` : '';
    })
    .find(Boolean);
  const browser = brand ? `${brand.brand.replace(/^(Google|Microsoft) /, '')} ${brand.version}` : (fromAgent ?? '');
  const fields = Object.entries({ version, 'system-version': system, browser }).filter(([, value]) => value);
  return [form, ...fields.map(([id, value]) => `${id}=${encodeURIComponent(value)}`)].join('&');
}
