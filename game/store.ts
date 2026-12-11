/** Stub: the tests come first. */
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

interface Store {
  read: (name: string) => Promise<string | undefined>;
  save: (name: string, base64: string) => Promise<void>;
}

export function pageStore(to: { repo: string; key: string; ask: Ask }): Store {
  const no = () => Promise.reject(new Error(`not written yet: ${to.repo}`));
  return { read: no, save: no };
}
