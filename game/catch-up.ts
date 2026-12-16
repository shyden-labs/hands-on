import type { Tools } from './update.ts';

/** Stub until its tests have been seen failing (shyden-labs/hands-on#77). */
export const catchUp: (tools: Pick<Tools, 'run' | 'say'>) => void = () => undefined;
