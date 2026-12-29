/**
 * A count as the page writes it, such as 1,234 (shyden-labs/hands-on#331). One shared formatter: MDN
 * (Number.prototype.toLocaleString, Performance) advises an Intl.NumberFormat and its format() for many numbers, as
 * toLocaleString sets its formatting up again on every call.
 */
const BRITISH = new Intl.NumberFormat('en-GB');

export const count = (n: number): string => BRITISH.format(n);
