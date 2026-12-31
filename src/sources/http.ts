export type SourceOptions = {
  fetcher?: typeof fetch;
  /** How to pause between tries. Tests skip the waiting. */
  wait?: (ms: number) => Promise<void>;
};

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const TRIES = 3;

/**
 * Gets JSON from a public site and hands it to `read`. A failed request, or a reply that `read`
 * rejects by throwing, is tried again after 1 and then 2 seconds. A 404 returns null at once.
 */
export async function getJson<T>(
  url: string,
  read: (body: unknown) => T,
  { fetcher = fetch, wait = sleep }: SourceOptions = {},
): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`${new URL(url).host} replied with status ${response.status}`);
      return read(await response.json());
    } catch (error) {
      if (attempt === TRIES) throw error;
      await wait(attempt * 1000);
    }
  }
}

/** The date if it is a real YYYY-MM-DD one, else null. */
export function realDate(text: string): string | null {
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text ? text : null;
}
