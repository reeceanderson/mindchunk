import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { fileUrl, saveFile } from "./files";

const URL_RE = /https?:\/\/[^\s<>"')]+/i;

export function firstUrl(text: string): string | null {
  return text.match(URL_RE)?.[0]?.replace(/[.,;:!?]+$/, "") ?? null;
}

export type LinkPreview = { title: string | null; image: string | null };
const NONE: LinkPreview = { title: null, image: null };

/** Loopback, private, link-local, carrier-grade NAT and other non-public addresses. */
function privateAddress(ip: string): boolean {
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") ||
    v6.startsWith("fea") || v6.startsWith("feb") || v6.startsWith("ff");
}

/** Only public web addresses: a pasted link must never make the server poke at its own network. */
async function publicUrl(raw: string): Promise<URL | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => privateAddress(a.address))) return null;
  } catch {
    return null;
  }
  return url;
}

/** GET with every redirect checked, a deadline, and at most `max` bytes read. */
async function getPublic(raw: string, accept: string, max: number, deadline: AbortSignal): Promise<{ url: URL; type: string; body: Uint8Array } | null> {
  let next = raw;
  for (let hop = 0; hop < 5; hop++) {
    const url = await publicUrl(next);
    if (!url) return null;
    const res = await fetch(url, {
      signal: deadline,
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MindchunkBot/1.0; link preview)", Accept: accept, "Accept-Language": "en" },
    });
    if (res.status >= 300 && res.status < 400) {
      const to = res.headers.get("location");
      await res.body?.cancel();
      if (!to) return null;
      next = new URL(to, url).toString();
      continue;
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      return null;
    }
    if (Number(res.headers.get("content-length") ?? 0) > max && !accept.includes("html")) {
      await res.body.cancel();
      return null;
    }
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.length;
      if (size >= max) {
        await reader.cancel();
        // A page's preview tags are in its head, so a cut-off page is fine; a cut-off image isn't.
        if (!accept.includes("html")) return null;
        break;
      }
    }
    const body = new Uint8Array(size);
    let o = 0;
    for (const p of parts) {
      body.set(p.subarray(0, Math.min(p.length, size - o)), o);
      o += p.length;
    }
    return { url, type: res.headers.get("content-type") ?? "", body };
  }
  return null;
}

function decode(s: string) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** The value of a <meta property|name="…" content="…"> tag, whichever order its attributes come in. */
function meta(html: string, ...names: string[]): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const name of names) {
    for (const tag of tags) {
      const key = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1];
      if (key?.toLowerCase() !== name) continue;
      const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const v = content?.[1] ?? content?.[2];
      if (v?.trim()) return decode(v);
    }
  }
  return null;
}

function youTubeId(url: URL): string | null {
  const h = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  if (h === "youtu.be") return url.pathname.slice(1).split("/")[0] || null;
  if (h !== "youtube.com") return null;
  if (url.pathname === "/watch") return url.searchParams.get("v");
  return url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] ?? null;
}

/** YouTube serves its preview tags only to some clients; its oEmbed answer and thumbnail are reliable. */
async function youTube(url: URL, id: string, deadline: AbortSignal): Promise<{ title: string | null; image: string | null }> {
  let title: string | null = null;
  const o = await getPublic(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url.toString())}`, "application/json", 100_000, deadline).catch(() => null);
  try {
    if (o) title = (JSON.parse(new TextDecoder().decode(o.body)) as { title?: string }).title ?? null;
  } catch {}
  return { title, image: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` };
}

/**
 * A link's title and preview picture. The picture is saved with the capture, so it shows
 * even if the site blocks hotlinking or goes away; if it can't be saved, its address is kept.
 * Never throws; gives up after 10 seconds.
 */
export async function unfurl(link: string, owner?: { userId: string; chunkId: string }): Promise<LinkPreview> {
  const deadline = AbortSignal.timeout(10_000);
  try {
    const start = await publicUrl(link);
    if (!start) return NONE;
    let title: string | null = null;
    let image: string | null = null;
    const yt = youTubeId(start);
    if (yt) {
      ({ title, image } = await youTube(start, yt, deadline));
    } else {
      const page = await getPublic(link, "text/html,application/xhtml+xml", 1_000_000, deadline);
      if (!page) return NONE;
      if (page.type.startsWith("image/")) {
        image = page.url.toString();
      } else if (page.type.includes("html")) {
        const html = new TextDecoder().decode(page.body);
        title = meta(html, "og:title", "twitter:title") ?? (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]+)<\/title>/i)![1]) : null);
        const img =
          meta(html, "og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "image") ??
          html.match(/<link\b[^>]*rel=["']image_src["'][^>]*href=["']([^"']+)["']/i)?.[1] ??
          null;
        if (img) {
          try {
            image = new URL(decode(img), page.url).toString();
          } catch {}
        }
      } else {
        return NONE;
      }
    }
    if (image && owner) {
      const pic = await getPublic(image, "image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.8", 8_000_000, deadline).catch(() => null);
      const id = pic ? await saveFile(owner.userId, pic.body, { role: "link", chunkId: owner.chunkId }).catch(() => null) : null;
      if (id) image = fileUrl(id);
      else if (!image.startsWith("https://")) image = null; // Don't show plain-http pictures on an https page.
    }
    return { title: title ? title.slice(0, 200) : null, image };
  } catch {
    return NONE;
  }
}
