import "server-only";



const URL_RE = /https?:\/\/[^\s<>"')]+/i;

export function firstUrl(text: string): string | null {
  return text.match(URL_RE)?.[0] ?? null;
}

function meta(html: string, ...names: string[]): string | null {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`,
      "i",
    );
    const m = html.match(re);
    if (m) return decode(m[1] ?? m[2]);
  }
  return null;
}

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/** Fetches a page's title and preview image. Never throws; gives up after 6 seconds. */
export async function unfurl(url: string): Promise<{ title: string | null; image: string | null }> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MindchunkBot/0.1)", Accept: "text/html" },
      redirect: "follow",
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return { title: null, image: null };
    const html = (await res.text()).slice(0, 300_000);
    const title = meta(html, "og:title", "twitter:title") ?? html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ?? null;
    let image = meta(html, "og:image", "twitter:image");
    if (image) image = new URL(image, url).toString();
    return { title: title ? decode(title).slice(0, 200) : null, image };
  } catch {
    return { title: null, image: null };
  }
}
