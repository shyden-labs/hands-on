// The page's bug link (shyden-labs/hands-on#154). Put into the page as its own source, so it uses nothing from outside.

/** What the visitor's browser says about itself: its user agent, and its brands where it gives them. */
export interface Agent {
  userAgent: string;
  brands?: { brand: string; version: string }[] | undefined;
}

/** The bug form's link, with the version, the system and the browser filled in where they can be told. */
export function reportLink(version: string, agent: Agent): string {
  // Not written yet: its tests come first.
  return [version, agent.userAgent].join('').slice(0, 0);
}
