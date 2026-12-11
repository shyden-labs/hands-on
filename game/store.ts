// Saves the player's own files to the repository's `results` branch, from the public page.

interface Asked {
  method?: string;
  body?: string;
  headers: Record<string, string>;
}
interface Reply {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}
type Ask = (url: string, options: Asked) => Promise<Reply>;

/** Reads and saves files, in base64, with the owner's GitHub key. The page runs this too, so it uses nothing from outside itself. */
export function pageStore({ repo, key, ask }: { repo: string; key: string; ask: Ask }) {
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json' };
  const fileAt = (name: string) => `https://api.github.com/repos/${repo}/contents/${name}`;
  const check = ({ ok, status }: Reply) => {
    if (status === 401 || status === 403) throw Object.assign(new Error('GitHub did not accept the key.'), { refused: true });
    if (!ok) throw new Error(`GitHub answered ${status}.`);
  };
  const find = async (name: string) => {
    const reply = await ask(`${fileAt(name)}?ref=results`, { headers });
    if (reply.status === 404) return undefined;
    check(reply);
    return (await reply.json()) as { sha: string; content: string };
  };
  const put = async (name: string, content: string) => {
    const there = await find(name);
    const reply = await ask(fileAt(name), {
      method: 'PUT',
      headers,
      body: JSON.stringify({ message: `Save ${name} from the page`, content, branch: 'results', ...(there && { sha: there.sha }) }),
    });
    if (reply.status === 404) throw new Error('nothing has been published yet.');
    check(reply);
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    read: async (name: string) => (await find(name))?.content.replaceAll('\n', ''),
    /** One at a time: GitHub refuses a save that another has overtaken. */
    save: (name: string, base64: string): Promise<void> => {
      const saving = last.then(() => put(name, base64));
      last = saving.catch(() => undefined);
      return saving;
    },
  };
}
