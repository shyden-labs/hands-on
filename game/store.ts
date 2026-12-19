// Saves the player's own files to the repository's `results` branch, from the public page, through the sign-in Worker:
// the Worker holds the owner's GitHub key in the copy's cookie, so the page holds none (shyden-labs/hands-on#227).

/** Reads and saves files, in base64, through the Worker. The page runs this too, so it uses nothing from outside itself. */
export function pageStore({ worker, repo, ask }: { worker: string; repo: string; ask: typeof fetch }) {
  const fileAt = (name: string) => `${worker}/file?repo=${repo}&name=${name}`;
  const check = async (reply: Response) => {
    if (reply.ok) return;
    const { error } = (await reply.json().catch((): unknown => ({}))) as { error?: string };
    if (reply.status === 401) throw Object.assign(new Error('GitHub signed you out.'), { refused: true });
    if (error === 'unreachable') throw new Error('GitHub could not be reached.');
    throw new Error(error ?? `GitHub answered ${reply.status}.`);
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    read: async (name: string) => {
      const reply = await ask(fileAt(name));
      if (reply.status === 404) return undefined;
      await check(reply);
      return ((await reply.json()) as { content: string }).content;
    },
    /** One at a time: GitHub refuses a save that another has overtaken. */
    save: (name: string, base64: string): Promise<void> => {
      const saving = last.then(async () => {
        const reply = await ask(fileAt(name), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: base64 }),
        });
        await check(reply);
      });
      last = saving.catch(() => undefined);
      return saving;
    },
  };
}
