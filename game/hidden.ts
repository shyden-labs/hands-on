// The hidden medals, scrambled so that reading the source gives none of them away. Unscrambling DATA spoils all of them.
// It holds only words and numbers, never code: each medal's `when` lists facts about an answer that must all be true.
import type { Entry } from './types.ts';

const DATA =
  'eyJtZWRhbHMiOlt7Im5hbWUiOiJPbiB0aGUgRG90Iiwid2hhdCI6IkdldCBvbmUgcmlnaHQgZXhhY3RseSBvbiB0aGUgaG91ciIsIndoZW4iOltbImNsb2NrIiwifiIsIjowMCQiXV19LHsibmFtZSI6IkhhcmQtRWFybmVkIERheSIsIndoYXQiOiJIaXQgdGhlIGRhaWx5IHRhcmdldCBhZnRlciBtaXNzaW5nIGF0IGxlYXN0IHR3aWNlIHRoYXQgZGF5Iiwid2hlbiI6W1sidG9kYXkiLCI9IiwzXSxbIm1pc3Nlc1RvZGF5IiwiPj0iLDJdXX0seyJuYW1lIjoiRGFya2VzdCBCZWZvcmUgRGF3biIsIndoYXQiOiJHZXQgaXQgcmlnaHQgYWZ0ZXIgdGhyZWUgbWlzc2VzIGluIGEgcm93Iiwid2hlbiI6W1sibWlzc1J1biIsIj49IiwzXV19LHsibmFtZSI6IlNlZS1TYXciLCJ3aGF0IjoiR28gdXAgYW5kIGRvd24gaW4gZGlmZmljdWx0eSBvbiB0aGUgc2FtZSBkYXkiLCJ3aGVuIjpbWyJtb3ZlcyIsIj0iLDJdXX0seyJuYW1lIjoiRm91ci1Db3Vyc2UgTWVhbCIsIndoYXQiOiJVc2UgZm91ciBza2lsbHMgaW4gb25lIHBpZWNlIiwid2hlbiI6W1sidG9waWNzIiwiPj0iLDRdXX0seyJuYW1lIjoiQnVybmluZyBCb3RoIEVuZHMiLCJ3aGF0IjoiR2V0IG9uZSByaWdodCBiZWZvcmUgOCBhbSBhbmQgYWZ0ZXIgMTAgcG0gb24gdGhlIHNhbWUgZGF5Iiwid2hlbiI6W1siZWFybGllc3QiLCI8PSIsN10sWyJsYXRlc3QiLCI+PSIsMjJdXX0seyJuYW1lIjoiTHVja3kgZm9yIFNvbWUiLCJ3aGF0IjoiR2V0IDEzIHJpZ2h0IGluIGEgcm93Iiwid2hlbiI6W1sicnVuIiwiPSIsMTNdXX0seyJuYW1lIjoiQSBEb3plbiBhbmQgT25lIiwid2hhdCI6IldyaXRlIGV4YWN0bHkgMTMgbGluZXMgaW4gb25lIHBpZWNlIiwid2hlbiI6W1sibGluZXMiLCI9IiwxM11dfSx7Im5hbWUiOiJSb3VuZCBOdW1iZXIiLCJ3aGF0IjoiUmVhY2ggYW4gWFAgdG90YWwgd2l0aCB0d28gemVyb3Mgc2lkZSBieSBzaWRlIiwid2hlbiI6W1sieHAiLCI+PSIsMV0sWyJ4cFRvdGFsIiwifiIsIjAwIl1dfSx7Im5hbWUiOiJUaWNrLCBUb2NrIiwid2hhdCI6IkdldCB0d28gcmlnaHQgaW4gbmVpZ2hib3VyaW5nIG1pbnV0ZXMiLCJ3aGVuIjpbWyJzaW5jZUxhc3QiLCI9IiwxXV19LHsibmFtZSI6IlR3byBhdCBPbmNlIiwid2hhdCI6IkdldCB0d28gcmlnaHQgaW4gdGhlIHNhbWUgbWludXRlIiwid2hlbiI6W1sic2luY2VMYXN0IiwiPSIsMF1dfSx7Im5hbWUiOiJUaGUgQW5zd2VyIiwid2hhdCI6IldyaXRlIGV4YWN0bHkgNDIgbGluZXMgaW4gb25lIHBpZWNlIiwid2hlbiI6W1sibGluZXMiLCI9Iiw0Ml1dfSx7Im5hbWUiOiJDdXR0aW5nIEl0IEZpbmUiLCJ3aGF0IjoiR2V0IG9uZSByaWdodCBhdCAyMzo1OSIsIndoZW4iOltbImNsb2NrIiwiPSIsIjIzOjU5Il1dfSx7Im5hbWUiOiJKYWNrcG90Iiwid2hhdCI6IldpbiB0ZW4gbWVkYWxzIHdpdGggb25lIGFuc3dlciIsIndoZW4iOltbImVhcm5lZCIsIj49IiwxMF1dfSx7Im5hbWUiOiJPbmUgV2hvbGUgQnl0ZSIsIndoYXQiOiJHZXQgeW91ciAyNTZ0aCBhbnN3ZXIgcmlnaHQiLCJ3aGVuIjpbWyJ3aW5zIiwiPSIsMjU2XV19LHsibmFtZSI6IlNvIENsb3NlIiwid2hhdCI6IkNvbWUgYmFjayB0aGUgZGF5IGFmdGVyIGZhbGxpbmcgb25lIHNob3J0IG9mIHRoZSB0YXJnZXQiLCJ3aGVuIjpbWyJnYXAiLCI9IiwxXSxbImRheUJlZm9yZSIsIj0iLDJdXX0seyJuYW1lIjoiV2hlcmUgV2VyZSBXZT8iLCJ3aGF0IjoiQ29tZSBiYWNrIGFmdGVyIGEgd2VlayBhd2F5Iiwid2hlbiI6W1siZ2FwIiwiPj0iLDddXX0seyJuYW1lIjoiRnVsbCBIb3VzZSIsIndoYXQiOiJGaWxsIGZvdXIgYmxhbmtzIGluIG9uZSBwaWVjZSIsIndoZW4iOltbImJsYW5rcyIsIj49Iiw0XV19LHsibmFtZSI6IkZhaXItTWluZGVkIiwid2hhdCI6IktlZXAgeW91ciBvd24gdmVyc2lvbiwgdGhlbiB0aGUgQUkncywgb25lIGFmdGVyIHRoZSBvdGhlciIsIndoZW4iOltbImtlcHQiLCI9IiwibWluZSBjbGF1ZGUiXV19LHsibmFtZSI6IkhhaWt1Iiwid2hhdCI6IkdldCB0ZW4gb25lLWxpbmUgcGllY2VzIHJpZ2h0Iiwid2hlbiI6W1sibGluZXMiLCI9IiwxXSxbInNhbWVMaW5lcyIsIj0iLDEwXV19LHsibmFtZSI6IkNyZWF0dXJlIG9mIEhhYml0Iiwid2hhdCI6IkdldCB0ZW4gaW4gYSByb3cgcmlnaHQgaW4gdGhlIHNhbWUgbGFuZ3VhZ2UiLCJ3aGVuIjpbWyJtaXgxMCIsIj0iLDFdXX0seyJuYW1lIjoiTmV2ZXIgU2l0cyBTdGlsbCIsIndoYXQiOiJVc2UgZml2ZSBsYW5ndWFnZXMgaW4gZml2ZSBhbnN3ZXJzIiwid2hlbiI6W1sibWl4NSIsIj0iLDVdXX0seyJuYW1lIjoiQmFjayB0byBTcXVhcmUgT25lIiwid2hhdCI6IkZhbGwgdG8gZGlmZmljdWx0eSAxIGFmdGVyIHJlYWNoaW5nIDUgb3IgbW9yZSIsIndoZW4iOltbInJpZ2h0IiwiPSIsZmFsc2VdLFsidG8iLCI9IiwxXSxbImJlc3QiLCI+PSIsNV1dfSx7Im5hbWUiOiJVbmx1Y2t5IFRoaXJ0ZWVuIiwid2hhdCI6Ik1pc3Mgb25lIGF0IGRpZmZpY3VsdHkgMTMiLCJ3aGVuIjpbWyJyaWdodCIsIj0iLGZhbHNlXSxbImZyb20iLCI9IiwxM11dfSx7Im5hbWUiOiJUaGUgUXVpZXQgV2VlayIsIndoYXQiOiJHZXQgb25lIHJpZ2h0IGJldHdlZW4gQ2hyaXN0bWFzIGFuZCBOZXcgWWVhciIsIndoZW4iOltbImRhdGUiLCI+PSIsIjEyLTI3Il0sWyJkYXRlIiwiPD0iLCIxMi0zMCJdXX0seyJuYW1lIjoiVGhlIFByb2RpZ2FsIENvZGVyIiwid2hhdCI6IkNvbWUgYmFjayBhZnRlciBhIG1vbnRoIGF3YXkiLCJ3aGVuIjpbWyJnYXAiLCI+PSIsMzBdXX0seyJuYW1lIjoiQW5uaXZlcnNhcnkiLCJ3aGF0IjoiR2V0IG9uZSByaWdodCBhIHllYXIgdG8gdGhlIGRheSBhZnRlciB0aGUgZmlyc3QiLCJ3aGVuIjpbWyJ5ZWFycyIsIj0iLDFdXX0seyJuYW1lIjoiV2h5IEFyZSBZb3UgQXdha2U/Iiwid2hhdCI6IkdldCBvbmUgcmlnaHQgYXQgMyBhbSBvbiBhIE1vbmRheSIsIndoZW4iOltbIndlZWtkYXkiLCI9IiwxXSxbImhvdXIiLCI9IiwzXV19LHsibmFtZSI6IlBhZ2UgRm91bmQgQWZ0ZXIgQWxsIiwid2hhdCI6IkdldCB5b3VyIDQwNHRoIGFuc3dlciByaWdodCIsIndoZW4iOltbIndpbnMiLCI9Iiw0MDRdXX0seyJuYW1lIjoiVGhyZWUgb2YgYSBLaW5kIiwid2hhdCI6IlJlYWNoIGFuIFhQIHRvdGFsIHdpdGggdGhlIHNhbWUgZGlnaXQgdGhyZWUgdGltZXMgcnVubmluZyIsIndoZW4iOltbInhwVG90YWwiLCJ+IiwiKFsxLTldKVxcMVxcMSJdXX1dLCJwcm9vZiI6W1s1LCIyMzo1OSIse30sMV0sWzI1LCIwNTozMCIse30sMV0sWzI1LCIyMjozMCIse30sMV0sWzI1LCIyMjozMSIse30sMV0sWzMwLCIwODoxNSIseyJsaW5lcyI6MTN9LDFdLFszMCwiMDg6MTUiLHsibGluZXMiOjQyfSwxXSxbMzEsIjA4OjIwIix7ImxpbmVzIjoxfSwxMF0sWzM1LCIwODozMCIseyJ0b3BpY3MiOlsiYnVnZml4Iiwic2VjdXJpdHkiLCJ0ZXN0cyIsInJlZmFjdG9yIl19LDFdLFs0MTAsIjA2OjAwIix7Im9rIjpmYWxzZX0sM11dfQ==';

export type Test = '=' | '>=' | '<=' | '*' | '~';
/** A fact about an answer, how to test it, and the value to test it against. */
export type Condition = readonly [fact: string, test: Test, value: string | number | boolean];
export type Facts = Record<string, unknown>;

interface Hidden {
  medals: { name: string; what: string; when: Condition[] }[];
  /** Answers that win them all, for the tests: the day, the time, what is different about them, and how many. */
  proof: [day: number, time: string, over: Partial<Entry>, count: number][];
}

export const { medals: HIDDEN, proof: HIDDEN_PROOF } = JSON.parse(Buffer.from(DATA, 'base64').toString()) as Hidden;

/** Each pattern, compiled the first time it is tested rather than on every answer (shyden-labs/hands-on#228). */
const patterns = new Map<string, RegExp>();
const pattern = (value: string): RegExp => {
  let compiled = patterns.get(value);
  if (!compiled) patterns.set(value, (compiled = new RegExp(value)));
  return compiled;
};
const TESTS: Record<Test, (fact: unknown, value: string | number | boolean) => boolean> = {
  '=': (fact, value) => fact === value,
  // Numbers and dates both, so neither is turned into the other.
  '>=': (fact, value) => (fact as typeof value) >= value,
  '<=': (fact, value) => (fact as typeof value) <= value,
  '*': (fact, value) => Number(fact) % Number(value) === 0,
  '~': (fact, value) => pattern(String(value)).test(String(fact)),
};
/** Whether every condition holds, given the facts. A fact that is missing holds nothing. */
export const holds = (when: readonly Condition[], facts: Facts): boolean => {
  for (const [fact, test, value] of when) if (facts[fact] === undefined || !TESTS[test](facts[fact], value)) return false;
  return true;
};
