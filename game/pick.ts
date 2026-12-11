/** One of a list, counting from 0: for a list that is known to be long enough. */
export const pick = <T>(list: readonly T[], i: number): T => list[i] as T;
