// A copy runs no Dependabot version updates (shyden-labs/hands-on#98). It keeps the original's file, which its checks
// read, with each updater's open pull request limit at 0: GitHub documents that as turning the updater's version
// updates off ("Disabling Dependabot version updates"), while security updates keep their own fixed limit.

/** Where Dependabot reads its settings, in the copy. */
export const DEPENDABOT = '.github/dependabot.yml';

/** The settings with every updater's version updates turned off. */
export function withoutVersionUpdates(text: string): string {
  return text.replaceAll(/^( {4}open-pull-requests-limit:) \d+$/gm, '$1 0');
}
