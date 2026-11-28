/**
 * One-time tokens for trusted arrivals from the link menu (SPEC 15.7). The background stores a random
 * token with the URL in `storage.session`; the reader checks and deletes it. A token works once only.
 */
export const TOKEN_LIFETIME_MS = 60_000;
const PREFIX = 'open-token:';

/** The storage area (browser.storage.session in the extension; a fake in tests). */
export interface TokenArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

interface TokenRecord {
  url: string;
  expires: number;
}

export async function issueToken(
  area: TokenArea,
  url: string,
  now = Date.now(),
  random: () => string = () => crypto.randomUUID(),
): Promise<string> {
  const token = random().replace(/-/g, '');
  await area.set({ [PREFIX + token]: { url, expires: now + TOKEN_LIFETIME_MS } satisfies TokenRecord });
  return token;
}

/** True when the token exists, matches the URL, and has not expired. The token is deleted in every case. */
export async function consumeToken(area: TokenArea, token: string, url: string, now = Date.now()): Promise<boolean> {
  if (!/^[0-9a-f]{32}$/.test(token)) return false;
  const key = PREFIX + token;
  const stored = (await area.get(key))[key] as TokenRecord | undefined;
  await area.remove(key);
  return Boolean(stored && stored.url === url && now <= stored.expires);
}
