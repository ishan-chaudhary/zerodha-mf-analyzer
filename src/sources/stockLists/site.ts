import { get, type SourceOptions } from "../http";

/** Where one fund house publishes the shares its funds hold. Each fund house has its own file here. */
export type StockListSite = {
  /** As written in AMFI's list. */
  fundHouse: string;
  /** The page to open when a person has to download the file. */
  page: string;
  /**
   * The address of the file with this fund's list for a month, or null when there is none yet.
   * Left out when the site doesn't let scripts in: then the app asks for the file instead.
   * `month` is the last day of the month, such as 2026-11-30.
   */
  findFile?: (fundName: string, month: string, options?: SourceOptions) => Promise<string | null>;
};

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

/** "2026-11-30" -> { year: "2026", month: "November", day: "30" } */
export function monthParts(month: string) {
  return { year: month.slice(0, 4), month: monthName.format(new Date(month)), day: month.slice(8) };
}

export async function getText(url: string, options: SourceOptions & { init?: RequestInit } = {}): Promise<string> {
  const text = await get(url, (response) => response.text(), { tries: 2, timeoutMs: 20_000, ...options });
  if (text === null) throw new Error(`${new URL(url).host} has moved its list of portfolio files`);
  return text;
}

export const postJson = (body: string): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body,
});

/** Every .xlsx or .zip address in a page, in full. An empty result means the page has changed. */
export function fileLinks(page: string, base: string): string[] {
  const links = page.replaceAll("&amp;", "&").match(/[^"'\\<>]+\.(?:xlsx|zip)(?:\?[^"'\\<>]*)?/gi) ?? [];
  if (links.length === 0) throw new Error(`${new URL(base).host} shows no portfolio files. Its page may have changed`);
  return links.map((link) => new URL(link, base).href);
}

/** Pages can link anywhere. The app only downloads from the fund house's own addresses. */
export function onlyFrom(hosts: string[], url: string | null | undefined): string | null {
  if (!url) return null;
  const { protocol, host } = new URL(url);
  if (protocol !== "https:" || !hosts.includes(host))
    throw new Error(`The download link points to an unexpected site, ${host}`);
  return url;
}

export const sameName = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
