export type SourceOptions = {
  fetcher?: typeof fetch;
  /** How to pause between tries. Tests skip the waiting. */
  wait?: (ms: number) => Promise<void>;
};

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The site itself is not working, so asking it about other funds is pointless for now. */
export class SiteDownError extends Error {
  override name = "SiteDownError";
}

type GetOptions = SourceOptions & { site?: string; tries?: number; timeoutMs?: number; init?: RequestInit };

/**
 * Asks a public site for something and hands the response to `read`. A failed request, or a reply
 * that `read` rejects by throwing, is tried again after a short pause. A 404 returns null at once.
 */
export async function get<T>(
  url: string,
  read: (response: Response) => Promise<T>,
  { fetcher = fetch, wait = sleep, site = new URL(url).host, tries = 3, timeoutMs = 10_000, init }: GetOptions = {},
): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" }).catch(() => {
        throw new SiteDownError(`${site} did not answer`);
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new SiteDownError(`${site} replied with status ${response.status}`);
      return await read(response);
    } catch (error) {
      if (attempt === tries) throw error;
      await wait(attempt * 1000);
    }
  }
}

export const getJson = <T>(url: string, read: (body: unknown) => T, options?: SourceOptions) =>
  get(url, async (response) => read(await response.json()), options);

/** The date if it is a real YYYY-MM-DD one, else null. */
export function realDate(text: string): string | null {
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text ? text : null;
}
